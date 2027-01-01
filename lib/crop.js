//========================================================================
// CROP AND REDUCE A PHOTO IN THE PAGE, BEFORE SENDING IT (fr : recadrer et réduire une photo avant l'envoi)
//========================================================================
// This file is the same in the projects that use it. No library, no style sheet.
//	const photo = await cropPhoto(element, input.files[0], { width: 600, height: 600 });
//	if (photo) formData.append('photo', photo);
// The result is a real file. Do not send it as base64 text: it is one third heavier, and PHP reads each « + » of a form as a space.

// OPEN THE FILE chosen by the person. Fails with image_not_readable when the browser cannot read it
async function importImage(file) {
	const image = new Image();
	image.src = URL.createObjectURL(file);
	try { await image.decode(); }
	catch { throw new Error('image_not_readable'); }
	finally { URL.revokeObjectURL(image.src); }
	if (!image.naturalWidth) throw new Error('image_not_readable'); // a drawing without a size
	return image;
}

// DRAW THE IMAGE so that it always fills the canvas. zoom: 1 or more.
// center: the point of the image in the middle of the canvas, { x: 0.5, y: 0.5 } for its own middle. Corrected here if it would leave an empty edge
// background: the colour put under a transparent image, or nothing to keep it transparent
function adjustImage(image, canvas, zoom, center, background) {
	const scale = coverScale(image, canvas.width, canvas.height) * zoom;
	const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
	const inside = (value, margin) => Math.min(Math.max(value, margin), 1 - margin);
	center.x = inside(center.x, canvas.width / width / 2);
	center.y = inside(center.y, canvas.height / height / 2);

	const context = canvas.getContext('2d');
	context.imageSmoothingQuality = 'high';
	context.clearRect(0, 0, canvas.width, canvas.height);
	if (background) {
		context.fillStyle = background;
		context.fillRect(0, 0, canvas.width, canvas.height);
	}
	context.drawImage(image, canvas.width / 2 - center.x * width, canvas.height / 2 - center.y * height, width, height);
}

// How much to multiply the image by, to cover this size
function coverScale(image, width, height) {
	return Math.max(width / image.naturalWidth, height / image.naturalHeight);
}

// GIVE THE CANVAS AS A FILE. The browser may not know the type asked for and give a PNG: the name follows the real type
function exportCanvas(canvas, type = 'image/jpeg', quality = 0.9) {
	return new Promise((resolve, reject) => canvas.toBlob(blob => blob
		? resolve(new File([blob], 'photo.' + blob.type.replace('image/', '').replace('jpeg', 'jpg'), { type: blob.type }))
		: reject(new Error('image_not_readable')), type, quality));
}

// THE FINAL IMAGE: never larger than the pixels of the photo, and reduced by halves, because one big reduction loses details
function finalCanvas(image, width, height, zoom, center, background) {
	const scale = coverScale(image, width, height) * zoom;
	const small = Math.max(scale, 1); // above 1, the photo has fewer pixels than asked for: the result is smaller
	let steps = 1;
	while (scale * steps <= 0.5) steps *= 2;
	let canvas = newCanvas(width / small * steps, height / small * steps);
	adjustImage(image, canvas, zoom, { ...center }, background);
	for (; steps > 1; steps /= 2) {
		const half = newCanvas(canvas.width / 2, canvas.height / 2);
		half.getContext('2d').drawImage(canvas, 0, 0, half.width, half.height);
		canvas = half;
	}
	return canvas;
}
function newCanvas(width, height) {
	return Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
}

// LET THE PERSON CROP THE PHOTO: drag it with the mouse or a finger, or use the arrow keys, and zoom with the slider.
// parent: an element of the page whose content is replaced. Promise of the File, or of null if the person cancels
async function cropPhoto(parent, file, { width = 600, height = 600, type = 'image/jpeg', quality = 0.9, texts = {} } = {}) {
	texts = { help: 'Drag the photo to place it in the frame, or use the arrow keys.', zoom: 'Zoom in', save: 'Use this photo', cancel: 'Cancel', ...texts };
	const image = await importImage(file);
	const background = (type == 'image/jpeg') ? 'white' : null; // JPEG knows no transparency
	const center = { x: 0.5, y: 0.5 };

	const box = Object.assign(document.createElement('div'), { className: 'crop_photo' });
	const canvas = Object.assign(newCanvas(width, height), { tabIndex: 0 });
	canvas.setAttribute('role', 'img');
	canvas.setAttribute('aria-label', texts.help);
	canvas.style = 'display: block; width: 100%; max-width: clamp(200px, 35vh, 400px); cursor: move; touch-action: none'; // the finger moves the photo, not the page
	const help = Object.assign(document.createElement('p'), { textContent: texts.help });
	const zoom = Object.assign(document.createElement('input'), { type: 'range', min: 1, max: 4, step: 0.01, value: 1 });
	zoom.setAttribute('aria-label', texts.zoom);
	zoom.style = 'display: block; width: 100%; max-width: clamp(200px, 35vh, 400px)';
	const save = Object.assign(document.createElement('button'), { type: 'button', className: 'crop_save', textContent: texts.save });
	const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'crop_cancel', textContent: texts.cancel });
	box.append(canvas, help, zoom, save, ' ', cancel);

	const draw = () => adjustImage(image, canvas, Number(zoom.value), center, background);
	const move = (x, y) => { // in pixels of the canvas
		const scale = coverScale(image, width, height) * zoom.value;
		center.x -= x / (image.naturalWidth * scale);
		center.y -= y / (image.naturalHeight * scale);
		draw();
	};
	zoom.addEventListener('input', draw);

	let last = null; // the last position of the mouse or finger that drags the photo
	canvas.addEventListener('pointerdown', event => {
		if (last) return; // a second finger
		canvas.setPointerCapture(event.pointerId); // follow it even outside the frame
		last = event;
	});
	canvas.addEventListener('pointermove', event => {
		if (event.pointerId != last?.pointerId) return;
		const ratio = width / canvas.clientWidth; // the frame is shown smaller than it is
		move((event.clientX - last.clientX) * ratio, (event.clientY - last.clientY) * ratio);
		last = event;
	});
	canvas.addEventListener('lostpointercapture', () => { last = null; });
	canvas.addEventListener('keydown', event => {
		const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
		if (!step) return;
		event.preventDefault(); // the page does not scroll
		move(...step);
	});
	box.addEventListener('click', event => event.preventDefault()); // inside a <label>, a click would open the file chooser again
	zoom.addEventListener('keydown', event => { if (event.key == 'Enter') event.preventDefault(); }); // inside a form, it would be sent

	draw();
	parent.replaceChildren(box);
	canvas.focus();
	return new Promise((resolve, reject) => {
		save.addEventListener('click', () => {
			box.remove();
			exportCanvas(finalCanvas(image, width, height, Number(zoom.value), center, background), type, quality).then(resolve, reject);
		});
		cancel.addEventListener('click', () => {
			box.remove();
			resolve(null);
		});
	});
}
