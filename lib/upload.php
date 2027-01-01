<?php
// RECEIVE A FILE: POST file=... from a logged-in account. Returns its new name, to store in the field of the record
//   {"file": "0f9c...e1.jpg"}
// What makes it safe: the name is chosen here, at random; only known extensions are accepted; the real content is checked;
// photos are written again, which removes everything hidden in them, including the place where they were taken.
// Before the first use: php lib/setup.php files. It creates the folder, where no program can run.
// Settings: UPLOAD_DIR (the folder), UPLOAD_MAX_MB (size of a file), UPLOADS_PER_DAY (per account), UPLOAD_EXTENSIONS (those accepted on this site),
// UPLOAD_PHOTO_SIDE (longest side of a photo, in pixels: larger ones are reduced, 0 keeps them)
// Anyone who has the address of a file can open it. The address cannot be guessed, but do not store secret documents this way.
define('MYSQL_BASE', getenv('ACCOUNTS_BASE') ?: 'club');
$_SERVER['REQUEST_URI'] = '/lib/upload.php'; // always the same address in the log of calls: it is used to count the uploads
ini_set('memory_limit', '256M'); // a photo of 24 megapixels takes 96 MB once opened, and as much again to turn it
include_once(__DIR__.'/init_api.php');

const PHOTO_PIXELS = 24000000; // largest photo: 6000 x 4000
// The content expected for each extension
const FILE_TYPES = array(
	'jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'pdf' => 'application/pdf',
	'mp3' => 'audio/mpeg', 'mp4' => 'video/mp4', 'zip' => 'application/zip',
	'txt' => 'text', 'csv' => 'text',
	// Office documents are zip archives: this file must be inside
	'docx' => 'word/document.xml', 'xlsx' => 'xl/workbook.xml', 'pptx' => 'ppt/presentation.xml',
	'odt' => 'content.xml', 'ods' => 'content.xml', 'odp' => 'content.xml');

// Is the content of the file really what its extension says?
function is_content(string $path, string $extension): bool {
	$expected = FILE_TYPES[$extension];
	if ($expected == 'text') return !str_contains(file_get_contents($path), "\0"); // served as plain text, whatever it contains
	if (!str_ends_with($expected, '.xml')) return (new finfo(FILEINFO_MIME_TYPE))->file($path) == $expected;

	$zip = new ZipArchive();
	if ($zip->open($path, ZipArchive::RDONLY) !== true) return false;
	$right = $zip->locateName($expected) !== false;
	if (str_starts_with($extension, 'od')) $right = $right && str_starts_with((string)$zip->getFromName('mimetype', 100), 'application/vnd.oasis.opendocument.');
	for ($i = 0; $i < $zip->numFiles; $i++)
		if (preg_match('/vbaProject\.bin$|^Basic\//i', $zip->getNameIndex($i))) $right = false; // no document with macros
	return $right;
}

function reduce_photo(GdImage $photo): GdImage {
	$side = (int)setting('UPLOAD_PHOTO_SIDE', '2400');
	$longest = max(imagesx($photo), imagesy($photo));
	if (!$side || ($longest <= $side)) return $photo;
	$width = max(1, (int)round(imagesx($photo) * $side / $longest));
	$height = max(1, (int)round(imagesy($photo) * $side / $longest));
	$small = imagecreatetruecolor($width, $height);
	imagealphablending($small, false); // keep the transparency
	imagecopyresampled($small, $photo, 0, 0, 0, 0, $width, $height, imagesx($photo), imagesy($photo));
	return $small;
}

// Write a photo again: only the picture is kept, turned the right way up, and reduced if it is larger than the site wants.
// The page already crops and reduces the photos of the fields marked SIZE_600x600, but anyone can call this address without the page
function save_photo(string $path, string $extension, string $target): bool {
	$size = @getimagesize($path);
	if (!$size) http_reply(400, 'file_content_refused');
	if ($size[0] * $size[1] > PHOTO_PIXELS) http_reply(400, 'photo_too_large');
	$photo = @imagecreatefromstring(file_get_contents($path));
	if (!$photo) http_reply(400, 'file_content_refused');
	if ($extension == 'jpg')
	{
		$angle = array(3 => 180, 6 => -90, 8 => 90)[@exif_read_data($path)['Orientation'] ?? 1] ?? 0;
		return imagejpeg(reduce_photo($angle ? imagerotate($photo, $angle, 0) : $photo), $target, 88);
	}
	if (!imageistruecolor($photo)) imagepalettetotruecolor($photo);
	$photo = reduce_photo($photo);
	imagesavealpha($photo, true); // keep the transparency
	return ($extension == 'png') ? imagepng($photo, $target) : imagewebp($photo, $target, 88);
}

try {
	if (empty($_CITIZEN['uuid'])) http_reply(401, 'login_required');
	$max = (float)setting('UPLOAD_MAX_MB', '10') * 1048576;
	$file = $_FILES['file'] ?? null;
	// PHP empties everything when the request is larger than post_max_size
	if (in_array($file['error'] ?? null, array(UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE), true) || (!$file && ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $max))) http_reply(400, 'file_too_large');
	if (!$file || ($file['error'] !== UPLOAD_ERR_OK) || !is_uploaded_file($file['tmp_name'])) http_reply(400, 'file_missing');
	if ($file['size'] > $max) http_reply(400, 'file_too_large');

	$today = mysqli_fetch_row(sql_prepared("SELECT COUNT(*) FROM `logs` WHERE `citizen_uuid`=? AND `api_action`='POST /lib/upload.php' AND `http_code`=200 AND `created` > NOW() - INTERVAL 1 DAY", $_CITIZEN['uuid']))[0];
	if ($today >= (int)setting('UPLOADS_PER_DAY', '50')) http_reply(429, 'too_many_files_today');

	$extension = str_replace('jpeg', 'jpg', strtolower(pathinfo($file['name'], PATHINFO_EXTENSION)));
	$accepted = explode(',', setting('UPLOAD_EXTENSIONS', implode(',', array_keys(FILE_TYPES))));
	if (!isset(FILE_TYPES[$extension]) || !in_array($extension, $accepted, true)) http_reply(400, 'file_extension_refused');
	if (!is_content($file['tmp_name'], $extension)) http_reply(400, 'file_content_refused');

	$folder = setting('UPLOAD_DIR', dirname(__DIR__).'/files');
	if (!is_file($folder.'/.htaccess')) http_reply(500, 'The folder of the files is missing: php lib/setup.php files');
	$name = bin2hex(random_bytes(16)).'.'.$extension;
	$saved = str_starts_with(FILE_TYPES[$extension], 'image/') ? save_photo($file['tmp_name'], $extension, $folder.'/'.$name) : move_uploaded_file($file['tmp_name'], $folder.'/'.$name);
	if (!$saved) http_reply(500, 'file_not_saved');
	chmod($folder.'/'.$name, 0644);
	$_JSON['file'] = $name;
	http_reply(200);
} catch (Throwable $e) { http_reply(500, "L".$e->getLine().":".$e); }
