// THE HOME PAGE: the introduction video and the tutorial. Its language: language.js, loaded after this file

// The tutorial on YouTube: write what follows "watch?v=" in the address of each video. While it is empty, the box stays hidden
const TUTORIAL = {en: 'RMht0flPE3E', fr: 'kM6CopufcTc'};

const introduction = document.querySelector('#intro video');
const introductionPlay = document.querySelector('#intro .play');
const tutorial = document.querySelector('#tutorial');
const tutorialPlay = tutorial.querySelector('.play');

function languageShown(language) {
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
