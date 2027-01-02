<img src="logo.svg" alt="" width="130">

# jsmakeapi

**Make your multi-server API in a minute. Free and private.**

Draw your servers, tables and fields, then get the PHP, rewrite rules, OpenAPI docs, JavaScript library, translation files and example pages. Your schema never leaves your browser, everything is stored in its local storage.

Watch the 3-minute tutorial: [in English](https://youtu.be/RMht0flPE3E), [in French](https://youtu.be/kM6CopufcTc).

From the structure of your MySQL databases, this generator writes:

- one **PHP API** per database (`api_json.php`), with add, edit, delete, read, search and count for every table, and a free summary that you write;
- the **`.htaccess`** that gives simple addresses: `/apiV1/get/outing/<uuid>/`;
- the **OpenAPI documentation** (`openapi.json`), and a page that shows it (`index.html`, which reads the same content in `openapi.js`);
- a **home page** (`index.html`), to read the documentation, try each method with a real form and copy the example code. It is written the first time only, and explains how to install the site;
- the **JavaScript** that calls the API (`lib/generated.js`), with short, readable functions. At the end, the `TABLES` list says who can read each table and whether it can be browsed, so a page can choose what to show.

The generated code is made to be read: it is commented, uses no library and is never minified.

![The structure editor](example/schema.png)

## Two versions, the same files

| | JavaScript (`tool.html`) | PHP (`jsmakeapi.php`) |
|---|---|---|
| You need | a browser | PHP 8 and MySQL 8 |
| Reads the structure | from your `.sql` files, opened by the browser | from MySQL |
| Your schema | **stays on your computer** | is read by the server that runs the generator |
| Draws tables | yes | no |
| Writes the files | in an archive to download | directly in the site folder |

The PHP version is the simplest one when the generator and MySQL are both on your machine: reload one page and the site is up to date. It only answers the computer it is installed on.

The JavaScript version can be offered by a website that never learns about your database. The page itself guarantees it: its `Content-Security-Policy`, at the top of `tool.html`, forbids the browser to send anything or to load anything from elsewhere. To be certain, download this repository, go offline and open `tool.html`: everything works.

After a change in `lib/`, run `node test/copy_lib.js`: it refreshes the copy that goes in the archive (`js/lib_files.js`).

`test/compare.sh` generates the example with both versions and checks that the files are identical, byte for byte.

## Try it in the browser

Open `tool.html`, then:

1. **Open**: the club example, an empty database, your `.sql` files or a project folder;
2. **Draw**: create the tables and their fields, drag the arrow from one table to another to link them, download the `.sql`;
3. **Generate**: check who can call each method, download the archive.

Your work is saved as you go in the local storage of the browser, on your computer only, and it is there again next time. "Forget this project" deletes it. The project title gives its name to the archive. A browser may clear this storage: download your files to keep them.

The page is in English or in French: choose the flag at the top. To add a language, copy `js/french.js`, translate it, then add its flag in `tool.html`.

`index.html` and `site/` are the home page of the website of this tool. The tool does not need them.

A server is a database and the API that serves it. "All servers" shows them side by side. A field can point to a record of another server: MySQL knows nothing of this link, so it is written in the settings (`external_references`) and the API checks it.

![Two linked servers](example/servers.png)

The downloaded `.sql` creates a new database. To change a database that already holds records, see below.

### Change an existing database

In "Draw", **Change an existing database** compares the structure of your database today (an export without the records, from phpMyAdmin or `mysqldump --no-data`) with the drawing, and writes the SQL that goes from one to the other. Nothing is run for you: read this file, make a copy of the database, then run it.

- A field or a table that disappears from the drawing is **kept**, until you tick that you accept to lose its data.
- A renamed field or table keeps its content: the page recognizes it by its description, and asks you.
- The file starts with controls. They count the records that would not fit: a text that is too long, a value that breaks a new rule, doubles, a link to nothing. If there are any, the file stops before changing anything.
- A new required field asks for the value to give to the records that already exist.

It works with MySQL 8.0.19 or later and MariaDB 10.5 or later. Triggers, views and primary keys are left to you. `test/change.js` runs each kind of change on a real database that holds records.

![Overview of tables and methods](example/overview.png)

## Try it with PHP

```bash
mysql --default-character-set=utf8mb4 -u root -p < example/club.sql
cp cfg/cfg_generator.example.php cfg/cfg_generator.php
cp cfg/site.example.jsonc cfg/site.jsonc
MYSQL_PASSWD=... php jsmakeapi.php FILES > page.html
```

`example/club.sql` drops the `club` database if it exists, then creates it again.

`FILES` is the first run: it also creates the empty files of `codecustom/`, `index.html` and `init_api.php` in the folder of each API, the home page if the site has no `index.html`, and a page in `example/` for each table that can be shown. After that, without `FILES`, only the generated files are rewritten.

This version of the generator needs MySQL 8: MariaDB gives other names to `CHECK` constraints, and some checks would silently disappear.

`cfg/site.jsonc` holds the settings of the site: databases, folders, language of the SQL comments, reserved fields, tables open to visitors. Every rule is explained in `cfg/site.example.jsonc`, and both versions read the same file.

## Run the API

The archive holds the whole site: unzip it on the server, open its `index.html` and follow "Install". With the PHP version, copy the `lib/` folder of this repository (at least `messages.json`, `home.html`, `password.html` and `example.html`) into the site before generating, next to the folder of the API:

| File | Role |
|---|---|
| `lib/init_api.php` | shared functions of the APIs: `http_reply`, `sql_prepared`, checks, tokens, quota |
| `lib/login.php` | login: e-mail and password in exchange for a signed token |
| `lib/passkey.php` | login without a password, with a passkey: Touch ID, Face ID, Windows Hello, code of the phone |
| `lib/signup.php` | sign-up: a link sent by e-mail, then the choice of a password |
| `lib/password.php`, `lib/password.html` | forgotten password: a link sent by e-mail, then the choice of a new one. The generator writes the page as `password.html`, next to `index.html` |
| `lib/linked.php` | before a deletion: the records that depend on this one, for an administrator |
| `lib/mail.php` | sends these e-mails: the only file to change to use another sending service |
| `lib/crop.js` | crop and reduce a photo in the page, before sending it. `lib/common.js` loads it when a field needs it. It also works alone: `cropPhoto(element, file, {width: 600, height: 600})` gives the new file |
| `lib/choice.js`, `lib/choice.css` | a row of buttons to choose one of a few values, and a field facing its label on one line. Load both in your page, before `lib/common.js`. They also work alone: `choiceRow([{value: 0, text: 'None'}, {value: 1, text: 'Read'}], {value: 1, required: true})` is used like a `<select>` |
| `lib/common.js` | shared functions of the pages: `callApi`, `login`, `showList`, `showRecord`, `showForm`, `checkRecord` |
| `lib/upload.php` | receives photos and files, checks them and gives them a name |
| `lib/lang/` | the texts of the pages, one file per language |
| `lib/voice.py` | on the command line: makes the sound files of the texts with ElevenLabs |
| `lib/explorer.js`, `lib/home.html` | the home page: documentation, tests and example code. For developers: remove it online if you do not need it |
| `lib/setup.php` | on the command line: make the token keys, prepare an account, create the folder of the files, hash a password |
| `lib/tests.php` | on the command line: test the rights and the checks of every API, see below |

`php lib/setup.php keys` makes the keys. The settings are environment variables, for example in the Apache configuration:

| Variable | Role |
|---|---|
| `MYSQL_HOST`, `MYSQL_LOGIN`, `MYSQL_PASSWD` | connection to MySQL |
| `JWT_PUBLIC_KEYS` | public key of the tokens, for every API |
| `JWT_PRIVATE_KEY` | private key, only for `login.php` and `passkey.php` |
| `ACCOUNTS_BASE` | database that contains `citizens`, for `login.php` (`club` by default) |
| `PASSKEY_ORIGINS` | address of the site, for the passkeys: `https://www.example.org`. Several are separated by commas |
| `SIGNUP_URL` | page that receives the sign-up link, for example `https://www.example.org/signup.html` |
| `PASSWORD_URL` | page that receives the link of a forgotten password, for example `https://www.example.org/password.html` |
| `MAIL_FROM` | sender of these e-mails |
| `SIGNUP_FIELDS` | other fields of `citizens` to fill in at sign-up, separated by commas (`username` by default) |
| `UPLOAD_DIR` | folder of the files received (`files`, next to `lib/`, by default) |
| `UPLOAD_MAX_MB`, `UPLOADS_PER_DAY` | size of a file (10 by default), number of files per account and per day (50 by default) |
| `UPLOAD_PHOTO_SIDE` | longest side of the photos kept, in pixels (2400 by default). Larger ones are reduced. `0` keeps them as they are |
| `UPLOAD_EXTENSIONS` | extensions accepted on this site, separated by commas. By default all those `upload.php` can check |
| `API_ORIGINS` | pages allowed from another host name, separated by commas |
| `API_ENV` | `test` to see the details of errors. Never online |
| `QUOTA_ACCOUNT`, `QUOTA_VISITOR` | seconds of processing per hour and per API (60 by default) |
| `REFUSAL_PAUSE` | milliseconds to wait before a refusal (100 by default) |

The generated API works with MySQL 8 and with MariaDB (tested with 10.11), which many hosting companies install by default. With MariaDB, avoid accented letters in the regular expression of a `CHECK`: values may be refused. You need Apache with `mod_rewrite` and `mod_env`, and the PHP modules `mysqli`, `mbstring` and `sodium`. If PHP runs apart from Apache (PHP-FPM), add `CGIPassAuth On` to the configuration of the site, otherwise Apache does not pass on the login token. `example/index.html` shows a complete page: list, login and form.

To receive files, run `php lib/setup.php files`, let the web server write in this folder, and give both addresses to the page: `const FILES = {upload: 'lib/upload.php', folder: 'files'};`. This needs the PHP modules `gd`, `exif`, `fileinfo` and `zip`. PHP refuses files above 2 MB by default: raise `upload_max_filesize` and `post_max_size`. Only accounts can send files. Each file gets a random name, its content is checked, and photos are written again, which removes the place where they were taken. **Anyone who has the address of a file can open it**: do not store secret documents this way.

Sign-up needs the `signups` table of `example/club.sql`, and PHP must be able to send e-mails with `mail()`. `example/signup.html` shows the page. The link works once, for 24 hours. The answer is the same when the address already has an account: only its owner learns it, by e-mail. Also close direct adding in `citizens` and editing of the address, as in `cfg/site.example.jsonc`.

For a forgotten password, `password.html` asks for the address, then receives the link. This needs the `password_links` table of `example/club.sql` (if your database already exists, copy this `CREATE TABLE` from there), `mail()`, and the settings `PASSWORD_URL` and `MAIL_FROM`. The link works once, for 60 minutes, and the database only keeps its fingerprint. At most 3 e-mails are sent to one address in 24 hours. Like sign-up, the answer is the same whether the address is known or not, and the owner of the account receives an e-mail when the password has changed. Two things to know:

- someone already logged in stays logged in until their token ends, one day at most, and passkeys still work;
- a logged-in account can also change its password through the API, without giving the old one. To allow only the link, except for administrators, add `passwd` to the `admin_fields` of `citizens` in `cfg/site.jsonc`.

With a passkey, people log in with their finger, their face or the code of their device. The private key never leaves the device: the database only keeps the public key, and a fake site cannot use it. People first log in with their password, then add a passkey: `showPasskeys('node', 'lib/passkey.php')` shows their keys and the button, `loginWithPasskey('lib/passkey.php', callback)` logs in. The home page and the example pages have both. This needs:

- the tables `passkeys` and `passkey_challenges` of `example/club.sql`. If your database already exists, copy these two `CREATE TABLE` from there;
- the setting `PASSKEY_ORIGINS`, and the PHP module `openssl`;
- `https`, or `http://localhost` for a test. An address made of numbers such as `127.0.0.1` does not work.

The keys are tied to the host name of the first address. With `https://example.org,https://www.example.org`, they work on both. If you change the name of the site later, people will have to add their keys again. The password still works: it is the way back in for someone who loses their device.

Without sign-up, `php lib/setup.php account` writes the SQL that adds an account. To make an account an administrator, add a row in `administrators`.

### Test the APIs

`lib/tests.php` calls every method of every table over HTTP, as a visitor, as the owner of a record, as another account and as an administrator. Run it on a copy of the site that is not online, with `API_ENV` set to `test`:

```
php lib/tests.php http://localhost/mysite
```

It reads your tables in MySQL, makes its own records, and checks that the API refuses what it must refuse: writing without an account, editing or deleting the record of someone else, reading a `[SECRET]` field, a private field or a record that is not published, a false or expired token, SQL slipped in a value or in the name of a field, a wrong or missing value. It adds three accounts and deletes them at the end, with everything they have added. Your own records are not touched, and the calls stay in `logs`. It stops if `API_ENV` is not `test`.

- `FAILED`: the API accepted something the rights of the table forbid, or an error came from the server. The command then ends with the exit code 1, so a script can stop a publication.
- `note`: the API refused something the rights allow, often because of one of your code blocks. Check that you want it.

If a field follows a rule the tests cannot guess, such as a regular expression, they say so: give an example in `cfg/tests.json`, `{"outings.code": "AB-123"}`. Your code blocks run during the tests: if one sends an e-mail or a payment, turn it off on this copy. The tests do not know what your own rules are for: add your own checks for those.

## Write the structure

Rights are set in the SQL comments, between square brackets.

| Table type | Effect |
|---|---|
| `[READONLY]` | every account reads, only administrators write |
| `[ADMIN]` | only administrators read and write |
| `[NODELETE]` | nobody deletes, not even the owner |
| `[PUBLIC]` | everyone reads, every account adds |
| `[PUBLISHED]` | visible only once the `published` field is filled. Before that, only administrators, the owner and those who have a role in it can read it (`members` in `cfg/site.jsonc`) |
| `[PERSONAL]` | only the fields marked `[PUBLIC]` are shown to others |

| Field | Effect |
|---|---|
| `[PUBLIC]` | shown to everyone in a `PERSONAL` table |
| `[SECRET]` | never sent back, to anyone |
| `[READONLY]` | edited only by an administrator |
| `[PERMANENT]` | never changes once added |
| `[EVOLUTIVE]` | a link (`..._uuid`) that may change, otherwise it is permanent |
| `[MULTILNG]` | text in several languages, in JSON: the form shows one box per language of `languages`, in `cfg/site.jsonc` |
| `[PAST]`, `[FUTURE]` | a date that must be past, or to come, today included |
| `[EMAIL]`, `[URL]`, `[DOMAIN]`, `[DIGITS]`, `[COLOR]` | what the text holds: the form shows the right control and explains mistakes. The check itself is the `CHECK` of the field |
| `[FILE\|MULTILNG]` | a file per language, a sound for example, in a `text` field: `{"en": "0f9c...e1.mp3", "fr": "77ab...02.mp3"}`. The form asks for one file per language of `languages`, and the page plays the one of its visitor. In the editor, choose “Sound in several languages”: it writes the `CHECK` |
| `[PHONE]` | an international number, saved as `+33612345678`. The form shows the list of countries with their flags, and visitors write the number as they are used to (`06 12 34 56 78`, `+41 79...`, `0033 6...`): the country follows the number, and a wrong length is pointed out without blocking. The first country is the one of the browser's language, or `const PHONE_COUNTRY = 'CH';` in your page |
| `[PASSWORD]` | a password. The form asks for it twice, or makes a strong one. The API refuses less than 12 characters, saves only a bcrypt fingerprint (`varchar(64)`) and never sends it back. If a required password is missing, the API makes one and gives it once, in `passwords`. To check it in a code block: `password_verify($typed, $record['field'])` |
| `[MONEY]` | an amount. Its currency is in the field of the same name followed by `_currency`, marked `[CURRENCY]`: `price` and `price_currency` |
| `[LEVEL]` | a number where each value contains the previous ones: the lower ones are coloured too |
| `[CODE_HTML]`, `[CODE_JSON]`, `[CODE_CSS]`... | code, always shown as text and never run |
| `[FILE]` | the name of a file received by `lib/upload.php` |
| `[FILE\|SIZE_600x600]` | a photo of this width and height, in pixels. The form shows a frame of this shape: people move and zoom their photo, and the page reduces it before sending it |

In the editor, choose what the field holds (an e-mail address, a phone number, an amount, a photo...): the MySQL type, the `CHECK` and these words are filled in for you. For a text in several languages, it also shows how many letters fit in each one.

When few values are possible, the form shows them all instead of a box to type in: a row of buttons up to 6 values, a list above. This concerns an `ENUM`, and a whole number limited by its `CHECK` to 20 values at most. To give names to the numbers, write them at the end of the comment. They can be translated in `lib/lang/`, like the other texts:

```sql
`table_outings` int NOT NULL DEFAULT 0 COMMENT '[LEVEL] Rights on outings: 0=None, 1=Read, 2=Add, 3=Edit, 4=Delete' CHECK (`table_outings` BETWEEN 0 AND 4)
```

Without the `CHECK`, the form offers the named values, but the API accepts any number.

Separate several words with a bar: `[PUBLIC|MULTILNG]`.

Some names are fixed: every table has the fields `uuid`, `created`, `created_by`, `updated` and `updated_by`, and a plural name whose last letter is removed for the singular (`outings`, `outing`). Accounts are in `citizens`. A `citizen_uuid` field names the owner of a record: only the owner can edit or delete it. The tables `logs`, `datalogs`, `signups`, `password_links`, `passkeys` and `passkey_challenges` are ignored: the shared functions fill them.

The lengths, types, `ENUM`, foreign keys and `CHECK` of MySQL become checks in the API, and in the forms of the page, which explain each mistake before anything is sent. Two kinds of `CHECK` are understood:

- the limits of a number or a date: ``CHECK (`places` >= 1 AND `places` <= 100)``, ``CHECK (`day` >= '2026-01-01')`` or `BETWEEN`;
- the format of a text, as a regular expression: ``CHECK (`email` REGEXP '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$')``. Like MySQL, it ignores capitals, unless the expression starts with `(?-i)`: ``CHECK (`code` REGEXP '(?-i)^[A-Z]{2}$')``.

MySQL still applies the others when it saves the record, and the API then answers `value_refused`.

For a field that points to another record, the editor asks what to do when that record is deleted:

| Choice | In SQL | Effect |
|---|---|---|
| refuse (by default) | nothing | the API answers `still_used_by_another_record` |
| delete this one too | `ON DELETE CASCADE` | MySQL deletes the records that point to it, whoever owns them, even in a `[NODELETE]` table, and without running their code blocks. To prevent it in some cases, write the check in block B of the delete method of the table pointed to |
| empty this field | `ON DELETE SET NULL` | the field can no longer be required |

These choices add up: if an outing is deleted with its member, and something else refuses to lose the outing, the member cannot be deleted either. The editor points it out.

In your pages, `removeRecord('node', 'club_outings', uuid, callback)` asks for a confirmation, then deletes. An administrator first sees the other records that MySQL would delete or empty, and those that prevent the deletion. They come from `GET /get/outing/?_linked=outings&uuid=...` (`lib/linked.php`), only for accounts that may delete in this table. A table they may not read is named, without a number. The links are read in MySQL, not in the generated code.

Between two servers, MySQL checks nothing on deletion, and these links are not shown.

In a form, a field that points to another table becomes a list of names: the first text field of that table that everyone may read. Put the name first, before the description. Beyond 100 records, or for a table that may only be searched, a search box appears.

`showForm()` checks by itself. If your page has its own form, call `checkRecord(FIELDS_club_outings, record)`: it returns the mistakes, field by field, and nothing if all is well. The messages are in the files of `lib/lang/`, below.

## Languages of the pages

`languages`, in `cfg/site.jsonc`, lists the languages of the site. In the browser, choose them in a list with their flags. The generator writes one file of texts for each one, `lib/lang/en.js`, `lib/lang/fr.js`..., plus English, the language of last resort:

```js
	"{table}_{field}_required": "« {field} » : ce champ est obligatoire.",
	"club.outings.day": "",
	"outings_day_too_soon": ""
```

- One message serves all the tables: the page replaces `{table}`, `{record}`, `{field}` and `{limit}`. They exist in English and French, in `lib/messages.json`.
- Then come the names of your tables, fields and `ENUM` choices, and the refusals of your code blocks. In the language of the SQL (`language`), they are taken from the comments.
- `""` remains to be translated. Until then, the page shows the first language of the site.

To translate, fill in the files by hand, or let an AI do it: the page writes the request to copy, five languages at a time, and reads the answer you paste. An answer that loses a `{field}` is refused, and a text already written is never replaced. **When you generate again, your texts are kept only if the generator can read them**: open the folder of the site first. For the format of one field, add a text such as `"club.citizens.email.format"`.

A page loads `lib/common.js`, then the files of `lib/lang/`, then `lib/generated.js`. `translate('login_required')` gives a text, and `addLanguageChoice(node, redraw)` adds the list of languages. To change one text in one page: `TRANSLATIONS.save = 'Send'`.

### Reading the texts aloud

With `const VOICE = 'voice';` in the page, forms get a button to listen to each label, and `speak('login_required')` reads any text. The voice of the browser is used, for free, unless you make better ones with [ElevenLabs](https://elevenlabs.io), an online service you pay for:

```bash
python3 lib/voice.py --voice Sarah --test     # a sample first
python3 lib/voice.py --voice Sarah            # one .mp3 per text, in voice/<language>/
```

The script says how many characters it will send, and asks before spending anything. It only sends new and changed texts. The API key is typed hidden or read in `ELEVENLABS_API_KEY`: never write it in a page or in the archive.

## Add your own code

The first run, with `FILES`, creates empty files in `codecustom/`, three per method:

- `A`: before the checks;
- `B`: after the checks, before the SQL;
- `C`: after the SQL, before the answer.

The `summary` method is different: the generator writes no content for it, its three blocks are yours. Each one answers someone else:

- `A`: visitors without an account, for example how many records there are;
- `B`: logged-in accounts, for example how many other people share their choices;
- `C`: administrators of the table, for example what was refused this week.

Until you write them, the API answers `404`. Each block comes with queries made for your table, in comments. They depend on its type and its fields: last publication for a `[PUBLISHED]` table, no group of less than 5 people when visitors cannot read the records themselves, who adds the most for a `[PUBLIC]` one, nothing for visitors in an `[ADMIN]` one. To use one: delete the first line, then the `//` before the one you want. In a page: `summaryclub_outings({}, answer => ...)`.

In the browser, open a method in the overview (or "Write the code of its methods" in the panel of a table) and write each block there. It is saved at each key pressed, in this browser only. **This is the one part of your project that cannot be generated again**: a red reminder stays at the top of the page until you download the archive. To go on later, or on another computer, unzip the archive and open its folder.

With the PHP version, fill in the files you need, then run the generator again: it puts the code into the API. Example in `codecustom/club_outings_post_B.php`:

```php
<?php
	// An outing is prepared at least 7 days ahead
	if (strtotime($outing["day"]) < time() + 7 * 86400) http_reply(400, "outings_day_too_soon");
```

A line starting with `// ON HOLD` leaves the block out. If a block has a syntax error, the API of that database is not rewritten and the error is shown. The PHP version checks the whole syntax, the JavaScript version only parentheses and braces.

## What is still missing

- Changing the e-mail address with a check.
- Deleting the files that no record uses any more.
- Choosing the name of the accounts table, always `citizens` today.

## Licence

[MIT](LICENSE): anyone can use, change and redistribute this code, even in a commercial project, as long as the author's name is kept. The code you generate is yours.
