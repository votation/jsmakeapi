// THE HOME PAGE: its language, the introduction video and the tutorial

// The tutorial on YouTube: write what follows "watch?v=" in the address of each video. While it is empty, the box stays hidden
const TUTORIAL = {en: 'RMht0flPE3E', fr: 'kM6CopufcTc'};

const LANGUAGE_CHOICE = 'jsmakeapi_language'; // the same name as in js/language.js: the tool opens in the language chosen here
const TITLES = {
	en: 'jsmakeapi: make your multi-server API in a minute',
	fr: 'jsmakeapi : créez votre API multi-serveurs en une minute'
};

const introduction = document.querySelector('#intro video');
const introductionPlay = document.querySelector('#intro .play');
const tutorial = document.querySelector('#tutorial');
const tutorialPlay = tutorial.querySelector('.play');

function showLanguage(language) {
	document.documentElement.lang = language;
	document.title = TITLES[language];
	for (const button of document.querySelectorAll('[data-language]'))
	{
		button.classList.toggle('current', button.dataset.language == language);
		button.setAttribute('aria-pressed', button.dataset.language == language);
	}
	introduction.poster = 'site/intro.jpg';
	introduction.src = `site/intro-${language}.mp4`;
	introduction.controls = false;
	introductionPlay.hidden = false;

	tutorial.hidden = !TUTORIAL[language];
	tutorial.querySelector('iframe')?.remove();
	tutorial.querySelector('img').src = `site/tutorial-${language}.jpg`;
	tutorial.querySelector('img').hidden = false;
	tutorialPlay.hidden = false;
}

introductionPlay.onclick = () => {
	introductionPlay.hidden = true;
	introduction.controls = true;
	introduction.play();
	introduction.focus();
};

// YouTube is only loaded now
tutorialPlay.onclick = () => {
	const player = document.createElement('iframe');
	player.src = `https://www.youtube-nocookie.com/embed/${TUTORIAL[document.documentElement.lang]}?autoplay=1`;
	player.title = document.title;
	player.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
	player.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube refuses to play without the name of the site
	tutorialPlay.hidden = true;
	tutorialPlay.before(player);
	tutorial.querySelector('img').hidden = true;
};

for (const button of document.querySelectorAll('[data-language]'))
	button.onclick = () => {
		try { localStorage.setItem(LANGUAGE_CHOICE, button.dataset.language); }
		catch {} // storage refused by the browser
		showLanguage(button.dataset.language);
	};

let chosen;
try { chosen = localStorage.getItem(LANGUAGE_CHOICE); }
catch {} // storage refused by the browser
showLanguage((chosen ?? navigator.language).startsWith('fr') ? 'fr' : 'en');
