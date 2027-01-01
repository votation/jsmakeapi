//========================================================================
// CHOOSE ONE OF A FEW VALUES: A ROW OF BUTTONS (fr : choisir une valeur parmi quelques-unes, avec une rangée de boutons)
//========================================================================
// This file is the same in the projects that use it. No library. The look comes from choice.css.
// Every choice is visible and one click is enough. Above about 6 values, a select is easier to read.
//
//	const row = choiceRow([{ value: 0, text: 'None' }, { value: 1, text: 'Read' }, { value: 2, text: 'Create' }], { value: 1, required: true });
//	form.append(row);
//
// Then use it like a select: row.value (always a text), row.disabled, row.required, row.focus(), the events input and change...
// These are real radio buttons: they work with the keyboard (Tab, then the arrows) and with screen readers.
// Do not put the row inside a <label>: a label is for one field only. Give the id of the text in labelledby.
//
//	choices      [{ value, text, title, disabled }]: title is shown when the mouse is over, a disabled choice is visible but cannot be chosen
//	name         the name of the field, if the form is sent without JavaScript
//	value        the current value. If it is not in the list, it gets its own button, so that it is never lost
//	required     false: a first button, showing emptyText, means « no answer »
//	cumulative   true: each value contains the previous ones, which are coloured too. The first one means « nothing »
//	labelledby   the id of the element that names the field
let choiceRows = 0; // each row needs its own name, otherwise two rows would share one choice

function choiceRow(choices, { name = '', value = '', required = false, cumulative = false, labelledby = '', emptyText = '–' } = {}) {
	const row = document.createElement('div');
	row.className = cumulative ? 'choice_row choice_cumulative' : 'choice_row';
	row.setAttribute('role', 'radiogroup');
	if (labelledby) row.setAttribute('aria-labelledby', labelledby);
	name ||= 'choice_' + (++choiceRows);

	// The radio button is invisible and covers its whole cell (choice.css)
	const addButton = ({ value, text, title = '', disabled = false }) => {
		const cell = document.createElement('span'), radio = document.createElement('input'), words = document.createElement('span');
		radio.type = 'radio';
		radio.name = name;
		radio.value = value;
		radio.title = title;
		radio.setAttribute('aria-label', text);
		words.textContent = text;
		words.setAttribute('aria-hidden', 'true'); // already read from the radio button
		cell.append(radio, words);
		row.append(cell);
		return { radio, cell, closed: disabled };
	};
	const empty = addButton({ value: '', text: emptyText });
	empty.cell.className = 'choice_empty';
	const buttons = [empty, ...choices.map(addButton)];
	const radios = () => buttons.map(button => button.radio);

	let off = false;
	const properties = {
		value: {
			get: () => radios().find(radio => radio.checked)?.value ?? '',
			set: value => {
				value = String(value ?? '');
				if (!radios().some(radio => radio.value == value)) {
					buttons.push(addButton({ value: value, text: value }));
					row.disabled = off;
					row.required = empty.cell.hidden;
				}
				for (const radio of radios()) radio.checked = (radio.value == value) && !(radio == empty.radio && empty.cell.hidden);
			}
		},
		disabled: {
			get: () => off,
			set: disabled => {
				off = Boolean(disabled);
				for (const { radio, closed } of buttons) radio.disabled = off || closed || (radio == empty.radio && empty.cell.hidden);
			}
		},
		required: {
			get: () => empty.cell.hidden,
			set: needed => {
				const before = row.value;
				empty.cell.hidden = Boolean(needed);
				for (const radio of radios()) radio.required = Boolean(needed);
				row.disabled = off;
				if (!before) empty.radio.checked = !needed;
			}
		},
		validity: { get: () => buttons[1].radio.validity }
	};
	Object.defineProperties(row, properties);
	row.setCustomValidity = message => buttons[1].radio.setCustomValidity(message);
	row.checkValidity = () => radios().every(radio => radio.checkValidity());
	row.reportValidity = () => buttons[1].radio.reportValidity();
	row.focus = () => (radios().find(radio => radio.checked) || radios().find(radio => !radio.disabled))?.focus();

	row.required = required;
	row.value = value;
	return row;
}
