// WRITE A .zip ARCHIVE, without compression: files = [{name, text}]
// Each file is written twice: its content, then a line in the table of contents placed at the end of the archive.

// Checksum required by the zip format (CRC-32)
function zipChecksum(bytes) {
	let sum = -1;
	for (const byte of bytes)
	{
		sum ^= byte;
		for (let bit = 0; bit < 8; bit++) sum = (sum >>> 1) ^ (sum & 1 ? 0xEDB88320 : 0);
	}
	return (sum ^ -1) >>> 0;
}

// Series of numbers [value, size in bytes], little end first
function zipNumbers(...numbers) {
	return Uint8Array.from(numbers.flatMap(([value, size]) => Array.from({length: size}, (_, i) => Math.floor(value / 256 ** i) & 255)));
}

function zipFile(files) {
	const now = new Date();
	const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
	const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
	const contents = [], index = [];
	let position = 0, indexSize = 0;
	for (const file of files)
	{
		const name = new TextEncoder().encode(file.name);
		const bytes = new TextEncoder().encode(file.text);
		// Version 2.0, names in UTF-8 (0x0800), no compression (0), date, checksum, sizes, length of the name
		const about = [[20, 2], [0x0800, 2], [0, 2], [time, 2], [day, 2], [zipChecksum(bytes), 4], [bytes.length, 4], [bytes.length, 4], [name.length, 2], [0, 2]];
		contents.push(zipNumbers([0x04034b50, 4], ...about), name, bytes);
		index.push(zipNumbers([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [position, 4]), name);
		position += 30 + name.length + bytes.length;
		indexSize += 46 + name.length;
	}
	const end = zipNumbers([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [indexSize, 4], [position, 4], [0, 2]);
	return new Blob([...contents, ...index, end], {type: 'application/zip'});
}
