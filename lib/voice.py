#!/usr/bin/env python3
"""Read the texts of lib/lang/ aloud with ElevenLabs: one sound file per text, in voice/<language>/

  python3 lib/voice.py --voice Sarah --test        sample: 5 texts per language, in voice/test/
  python3 lib/voice.py --voice Sarah               everything, in every language
  python3 lib/voice.py --voice Sarah --languages fr en
  python3 lib/voice.py --voice Sarah --redo fr/save.mp3

If it stops, run the same command again: only new and changed texts are sent and charged.
Texts with braces, such as {field}, change each time: the browser reads them.

The API key is read in ELEVENLABS_API_KEY, otherwise asked for (hidden). It is never written on the disk.
Run this on your computer or in a terminal of the server, never from a page: whoever has the key can spend your credits.
Python 3.8 or later, nothing to install."""
import argparse, getpass, json, os, re, sys, threading, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

API = os.environ.get("ELEVENLABS_API_URL", "https://api.elevenlabs.io")
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
stop = threading.Event()


class Fatal(Exception):
    pass


def read_texts(language):
    """The texts of lib/lang/<language>.js, which is JSON with lines of comments."""
    with open(f"{SITE}/lib/lang/{language}.js", encoding="utf-8") as file:
        text = file.read()
    texts = json.loads(re.sub(r"^\s*//.*$", "", text[text.index("= {") + 2:text.rindex("}") + 1], flags=re.M))
    return {name: text for name, text in texts.items() if text.strip() and "{" not in text and name != "language_flag"}


def sound_name(identifier):
    """The same name as in speak(), in lib/common.js"""
    return re.sub(r"[^A-Za-z0-9_.-]", "_", identifier) + ".mp3"


def call(key, path, body=None):
    """A request to the API. Tries again if there are too many requests, or if the server or the network fails."""
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(7):
        if stop.is_set():
            raise Fatal("stopped")
        request = urllib.request.Request(API + path, data=data, headers={"xi-api-key": key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=90) as answer:
                return answer.read()
        except urllib.error.HTTPError as error:
            reason = f"HTTP {error.code}: {error.read().decode('utf-8', 'replace')[:500]}"
            if error.code != 429 and error.code < 500:
                raise Fatal(reason)
        except OSError as error:
            reason = str(error)
        stop.wait(min(2 ** attempt, 30))
    raise Fatal(f"given up after 7 attempts: {reason}")


def find_voice(key, name):
    """The identifier of a voice of your account, from its name."""
    query = urllib.parse.urlencode({"search": name, "page_size": 100})
    voices = [voice for voice in json.loads(call(key, "/v2/voices?" + query))["voices"] if re.match(re.escape(name) + r"\b", voice["name"], re.I)]
    if len(voices) == 1:
        return voices[0]["voice_id"]
    if not voices:
        raise Fatal(f"no voice called {name} in your account: add it to My Voices, or give --voice-id")
    raise Fatal("several voices are possible, choose one with --voice-id:\n" + "\n".join(f"  {voice['voice_id']}  {voice['name']}" for voice in voices))


def write(path, content):
    """Written apart, then renamed: a file is never left half written."""
    with open(path + ".tmp", "wb") as file:
        file.write(content)
    os.replace(path + ".tmp", path)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--voice", help="name of a voice of your account")
    parser.add_argument("--voice-id")
    parser.add_argument("--model", default="eleven_v4", help="its languages: https://elevenlabs.io/docs/overview/models")
    parser.add_argument("--languages", nargs="+", metavar="xx")
    parser.add_argument("--redo", nargs="+", metavar="fr/save.mp3", default=[])
    parser.add_argument("--test", action="store_true")
    parser.add_argument("--parallel", type=int, default=3, help="requests at the same time")
    parser.add_argument("--yes", action="store_true", help="do not ask before spending credits")
    options = parser.parse_args()
    if not (options.voice or options.voice_id):
        parser.error("choose a voice: --voice or --voice-id")

    # WHAT REMAINS TO BE READ. done.json remembers the text and the voice of each sound file
    languages = options.languages or sorted(name[:-3] for name in os.listdir(f"{SITE}/lib/lang") if name.endswith(".js"))
    folder = f"{SITE}/voice" + ("/test" if options.test else "")
    done, todo = {}, []
    for language in languages:
        if not re.fullmatch(r"[\w-]+", language):
            raise Fatal(f"{language}: this is not the code of a language")
        os.makedirs(f"{folder}/{language}", exist_ok=True)
        try:
            with open(f"{folder}/{language}/done.json", encoding="utf-8") as file:
                done[language] = json.load(file)
        except FileNotFoundError:
            done[language] = {}
        texts = list(read_texts(language).items())
        for name, text in texts[:5] if options.test else texts:
            path = f"{language}/{sound_name(name)}"
            mark = [text, options.voice_id or options.voice, options.model]
            if (path in options.redo) if options.redo else (done[language].get(name) != mark or not os.path.exists(f"{folder}/{path}")):
                todo.append((language, name, path, mark))
    print(f"{len(todo)} texts to read, {sum(len(mark[0]) for *_, mark in todo)} characters. ElevenLabs charges them to your account.")
    if not todo or not (options.yes or input("Go on? (yes/no) ").strip().lower() in ("y", "yes")):
        return

    key = (os.environ.get("ELEVENLABS_API_KEY") or getpass.getpass("ElevenLabs API key (hidden): ")).strip()
    voice = options.voice_id or find_voice(key, options.voice)

    def read_aloud(language, name, path, mark):
        # Without language_code, a short text such as "6" or "date" may be read in the wrong language
        write(f"{folder}/{path}", call(key, f"/v1/text-to-speech/{urllib.parse.quote(voice)}?output_format=mp3_44100_128",
                                       {"text": mark[0], "model_id": options.model, "language_code": language}))

    ready, failure = 0, None
    with ThreadPoolExecutor(options.parallel) as pool:
        futures = {pool.submit(read_aloud, *task): task for task in todo}
        try:
            for future in as_completed(futures):
                language, name, path, mark = futures[future]
                try:
                    future.result()
                except Exception as error:
                    if not stop.is_set():
                        failure = f"{path}: {error}"
                    stop.set()
                    continue
                ready += 1
                done[language][name] = mark
                write(f"{folder}/{language}/done.json", json.dumps(done[language], ensure_ascii=False, indent="\t").encode())
                if ready % 50 == 0 or ready == len(todo):
                    print(f"  {ready}/{len(todo)}", flush=True)
        except KeyboardInterrupt:
            stop.set()
            failure = "interrupted"
    if failure:
        raise Fatal(f"{failure}\n{ready} files are ready. Run the same command again: they will not be charged twice.")


if __name__ == "__main__":
    try:
        main()
    except Fatal as error:
        sys.exit(f"ERROR: {error}")
