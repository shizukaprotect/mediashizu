# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""Dil testleri: iki dilin tabloları eş mi, arayüzde ve motorda çevrilmemiş yazı kaldı mı?"""
import ast
import itertools
import json
import os
import re
import shutil
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

HOME = Path(__file__).resolve().parent.parent
WEB = HOME / "web"
ANDROID = HOME / "android/app/src/main"
LETTER = re.compile(r"[^\W\d_]")
TURKISH = re.compile(r"[çğıöşüÇĞİÖŞÜ]")
# Her dilde aynı yazılan adlar.
NAMES = {"MediaShizu", "Türkçe", "English", "GPL-3.0", "Chrome", "Firefox", "Edge", "Brave", "Opera", "Safari"}


def tables() -> dict[str, dict[str, str]]:
    found, current = {}, None
    for line in (WEB / "i18n.js").read_text("utf-8").splitlines():
        if start := re.fullmatch(r"  (\w+): \{", line):
            current = found[start[1]] = {}
        elif line == "  },":
            current = None
        elif current is not None and not line.lstrip().startswith("//"):
            (key, text), = json.loads("{" + line.strip().rstrip(",") + "}").items()
            assert key not in current, f"iki kez yazılmış: {key}"
            current[key] = text
    return found


def without_comments(code: str) -> str:
    """Yorumları atar; tırnak içindeki "*/*" ve "https://" yorum sayılmaz."""
    parts = r'"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|//[^\n]*|/\*.*?\*/'
    return re.sub(parts, lambda found: found[0] if found[0][0] in "\"`" else "", code, flags=re.S)


class Page(HTMLParser):
    """Sayfadaki yazıları ve ekran okuyucu etiketlerini, bağlı oldukları anahtarla birlikte toplar."""

    VOID = {"input", "link", "meta", "img", "use", "path", "circle", "rect", "br"}

    def __init__(self):
        super().__init__()
        self.open, self.texts, self.keys, self.scripts = [], [], [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.scripts.append(attrs["src"])
        self.keys += [value for name, value in attrs.items() if name == "data-t" or name.startswith("data-t-")]
        for name in ("aria-label", "placeholder", "title", "alt"):
            if LETTER.search(attrs.get(name) or "") and attrs[name] != "https://":
                self.texts.append((attrs[name], attrs.get(f"data-t-{name}"), None))
        if tag not in self.VOID:
            self.open.append((tag, attrs))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID:
            self.open.pop()

    def handle_endtag(self, tag):
        while self.open.pop()[0] != tag:
            pass

    def handle_data(self, data):
        if LETTER.search(data) and self.open[-1][0] not in ("script", "style"):
            attrs = self.open[-1][1]
            self.texts.append((data.strip(), attrs.get("data-t"), attrs.get("data-n")))


def spellings(node: ast.AST, names: dict) -> list[str]:
    """Bir Python ifadesinin üretebileceği yazılar; değişken bölümler "{}" olur."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return [node.value]
    if isinstance(node, ast.JoinedStr):
        return ["".join(part.value if isinstance(part, ast.Constant) else "{}" for part in node.values)]
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        return [a + b for a, b in itertools.product(spellings(node.left, names), spellings(node.right, names))]
    if isinstance(node, ast.IfExp):
        return spellings(node.body, names) + spellings(node.orelse, names)
    if isinstance(node, ast.Name) and node.id in names:
        return spellings(names[node.id], names)
    return ["{}"]


def python_texts() -> set[str]:
    """Motorun ve sunucunun arayüze gönderdiği bütün yazılar."""
    found = set()
    for name in ("engine.py", "mediashizu.py", "studio.py"):
        tree = ast.parse((HOME / name).read_text("utf-8"))
        names = {node.targets[0].id: node.value for node in tree.body if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)}
        if "ERROR_HINTS" in names:
            for hint in names["ERROR_HINTS"].elts:
                found.update(spellings(hint.elts[1], names))
        if "TOOLS" in names:
            for label in names["TOOLS"].values:
                found.update(spellings(label, names))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and getattr(node.func, "id", "") in ("UserError", "StudioError"):
                found.update(spellings(node.args[0], names))
            if isinstance(node, ast.Call):
                for word in node.keywords:
                    if word.arg in ("error", "note"):
                        found.update(spellings(word.value, names))
            if isinstance(node, ast.Dict):
                for key, value in zip(node.keys, node.values):
                    if isinstance(key, ast.Constant) and key.value == "error":
                        found.update(spellings(value, names))
            if isinstance(node, ast.FunctionDef) and node.name == "explain":
                for part in ast.walk(node):
                    if isinstance(part, ast.Constant) and part.value.__class__ is str and TURKISH.search(part.value) and part is not node.body[0]:
                        found.add(part.value)
            if isinstance(node, ast.FunctionDef) and node.name == "diagnostics":  # raporun satır adları ve değerleri
                inside = {id(part) for text in ast.walk(node) if isinstance(text, ast.JoinedStr) for part in ast.walk(text) if part is not text}
                for part in itertools.chain.from_iterable(ast.walk(line) for line in node.body[1:]):
                    if isinstance(part, (ast.Constant, ast.JoinedStr)) and id(part) not in inside:
                        found.update(text for text in spellings(part, names) if TURKISH.search(text))
    # Yalnız değişkenden oluşanlar ve başka dildeki sabitler burada yakalanmaz; "[gizlendi]" gibi başka yazının içinde geçenler "server.in-" ile çevrilir.
    return {text for text in found if LETTER.search(text) and text not in ("MP3", "[gizlendi]", "çalışmadı")}


class LanguageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tables = tables()
        cls.tr, cls.en = cls.tables["tr"], cls.tables["en"]
        cls.script = without_comments((WEB / "app.js").read_text("utf-8"))
        cls.page = Page()
        cls.page.feed((WEB / "index.html").read_text("utf-8"))

    def test_tables_match(self):
        self.assertEqual(list(self.tables), ["tr", "en"])
        self.assertGreater(len(self.tr), 250)
        self.assertEqual(list(self.tr), list(self.en))
        for key in self.tr:
            with self.subTest(key):
                self.assertTrue(self.tr[key].strip() and self.en[key].strip())
                self.assertEqual(*(set(re.findall(r"\{(\w+)", table[key])) for table in (self.tr, self.en)))
                self.assertFalse(TURKISH.search(self.en[key]), self.en[key])

    def test_used_keys_exist(self):
        java = "".join(path.read_text("utf-8") for path in ANDROID.rglob("*.java"))
        used = set(self.page.keys)
        # Anahtarlar koşullu ifadelerle de seçildiği için bilinen bölüm adıyla başlayan bütün yazılara bakılır.
        sections = {key.split(".")[0] for key in self.tr}
        used |= {text for text in re.findall(r'"([a-z]+\.[a-z][a-z-]*)"', self.script) if text.split(".")[0] in sections}
        used |= set(re.findall(r"\bt\('([^']+)'\)", java))
        self.assertEqual(used - set(self.tr), set())
        self.assertGreater(len(used), 200)
        self.assertEqual({key for key in self.tr if not key.startswith("server.")} - used, set(), "kullanılmayan yazı")

    def test_page_has_no_loose_text(self):
        for text, key, number in self.page.texts:
            with self.subTest(text):
                if text not in NAMES and not re.fullmatch(r"[\d,]+x", text):  # hız seçenekleri dile göre biçimlenir
                    self.assertIsNotNone(key, "data-t eksik")
                    self.assertEqual(self.tr[key].replace("{n}", number or "{n}"), text)

    def test_script_has_no_loose_text(self):
        self.assertEqual(re.findall(r"[^\n]*[çğıöşüÇĞİÖŞÜ][^\n]*", self.script.replace("/klasör/i", "")), [])
        loose = r'(?:textContent[:=]?|textContent =|"aria-label":|toast\(|showMessage\(|ask\(|confirm\(|new Error\(|setHealth\("\w+",)\s*["`](?=[^"`]*[A-Za-z])[^"`]*["`]'
        self.assertEqual([text for text in re.findall(loose, self.script) if "MediaShizu" not in text], [])
        self.assertNotIn("innerHTML", self.script + (WEB / "i18n.js").read_text("utf-8"))

    def test_engine_texts_are_translated(self):
        known = {re.sub(r"\{\w+\}", "{}", text) for key, text in self.tr.items() if key.startswith("server.")}
        texts = python_texts()
        self.assertGreater(len(texts), 70)
        self.assertEqual(texts - known, set())

    def test_console_texts_have_both_languages(self):
        found = 0
        for name in ("engine.py", "mediashizu.py", "studio.py", "parts.py"):
            tree = ast.parse((HOME / name).read_text("utf-8"))
            calls = [node for node in ast.walk(tree) if isinstance(node, ast.Call)]
            pairs = [node for node in calls if getattr(node.func, "id", "") == "spoken"]
            inside = {id(part) for node in pairs for part in ast.walk(node)}
            for turkish, english in (node.args for node in pairs):
                self.assertFalse(TURKISH.search(english.value), english.value)
                self.assertNotEqual(turkish.value, english.value)
            found += len(pairs)
            for node in calls:
                if ast.unparse(node.func) in ("print", "sys.exit", "parser.add_argument", "argparse.ArgumentParser"):
                    loose = [part.value for part in ast.walk(node) if isinstance(part, ast.Constant) and isinstance(part.value, str) and id(part) not in inside]
                    self.assertEqual([text for text in loose if TURKISH.search(text)], [], name)
        self.assertGreater(found, 15)

    def test_console_language(self):
        code = "import engine; print(engine.CONSOLE)"
        clean = {name: value for name, value in os.environ.items() if name not in ("LC_ALL", "LC_MESSAGES", "LANG", "MEDIASHIZU_LANGUAGE", "PREFIX")}
        cases = [({"MEDIASHIZU_LANGUAGE": "en"}, "en"), ({"MEDIASHIZU_LANGUAGE": "tr", "LANG": "en_US.UTF-8"}, "tr")]
        if os.name == "posix":
            cases += [({"LANG": "en_US.UTF-8"}, "en"), ({"LC_ALL": "tr_TR.UTF-8", "LANG": "en_US.UTF-8"}, "tr"), ({"LANG": "de_DE.UTF-8"}, "tr"), ({}, "tr"),
                      ({"PREFIX": "/data/data/com.termux/files/usr", "LANG": "en_US.UTF-8"}, "tr")]
        for extra, wanted in cases:
            run = subprocess.run([sys.executable, "-W", "ignore", "-c", code], cwd=HOME, env=clean | extra, capture_output=True, text=True)
            self.assertEqual(run.stdout.strip(), wanted, (extra, run.stderr))

    def test_stored_words_match_the_tables(self):
        tree = ast.parse((HOME / "engine.py").read_text("utf-8"))
        words = next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "WORDS")
        self.assertEqual(list(words["tr"]), list(words["en"]))
        for language, table in self.tables.items():
            self.assertEqual([words[language][name].replace("{}", "{n}") for name in ("untitled", "item", "list")],
                             [table[key] for key in ("server.untitled", "server.item", "server.list")])

    def test_scripts_are_served(self):
        served = (HOME / "mediashizu.py").read_text("utf-8")
        for path in self.page.scripts:
            self.assertIn(f'"{path}": ("{path[1:]}"', served)
        self.assertLess(self.page.scripts.index("/i18n.js"), self.page.scripts.index("/app.js"))

    def test_android_texts(self):
        def strings(folder):
            return {node.attrib["name"]: node.text for node in ET.parse(ANDROID / "res" / folder / "strings.xml").getroot()}
        tr, en = strings("values"), strings("values-en")
        self.assertEqual(list(tr), list(en))
        for name in tr:
            self.assertEqual(sorted(re.findall(r"%\d\$[.\d]*[a-z]", tr[name])), sorted(re.findall(r"%\d\$[.\d]*[a-z]", en[name])), name)
            for text in (tr[name], en[name]):
                self.assertNotRegex(text, r"(?<!\\)['\"]", name)  # kaçışsız tırnak derlemede silinir
                self.assertNotRegex(re.sub(r"%\d\$[.\d]*[a-z]|%%", "", text), "%", name)
        used = set()
        for path in ANDROID.rglob("*.java"):
            code = without_comments(path.read_text("utf-8"))
            used |= set(re.findall(r"R\.string\.(\w+)", code))
            for line in code.splitlines():
                if not re.search(r"Log\.|IOException\(|MEDIASHIZU_LAUNCH", line):  # geliştirici için yazılanlar
                    self.assertEqual([text for text in re.findall(r'"[^"]*"', line) if TURKISH.search(text)], [], path.name)
        for path in ANDROID.rglob("*.xml"):
            used |= set(re.findall(r"@string/(\w+)", path.read_text("utf-8")))
        self.assertEqual(used, set(tr))

    @unittest.skipUnless(shutil.which("node"), "Node.js yok")
    def test_language_choice_and_text(self):
        script = r"""
          const fs = require("fs"), vm = require("vm"), assert = require("assert");
          const run = (saved, languages, code) => {
            const store = { "mediashizu-language": saved };
            const page = { navigator: { languages }, document: { documentElement: {}, querySelectorAll: () => [] },
              localStorage: { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value; } } };
            vm.createContext(page);
            return vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";" + code, page);
          };
          const same = (code, wanted, saved = "en", languages = ["tr-TR"]) => assert.strictEqual(run(saved, languages, code), wanted);
          same("language", "en");
          same("language", "tr", null);
          same("language", "en", null, ["de-DE", "en-GB", "tr"]);
          same("language", "tr", null, ["de-DE"]);
          same("language", "tr", "bozuk", ["tr"]);
          same("languageChoice('en'); applyLanguage(); document.documentElement.lang", "en", "tr");
          same("t('result.items', { n: 1 })", "1 item");
          same("t('result.items', { n: 1200 })", "1,200 items");
          same("t('result.items', { n: 1200 })", "1.200 öğe", "tr");
          same("t('common.percent', { n: 45 })", "%45", "tr");
          same("t('common.percent', { n: 45 })", "45%");
          same("t('job.play', { title: '{n} $& <b>' })", "Play: {n} $& <b>");
          same("fromServer('Kod yanlış.')", "Kod yanlış.", "tr");
          same("fromServer('Kod yanlış.')", "Wrong code.");
          same("fromServer('Yeterli yer yok: yaklaşık 5,3 GB gerekiyor, 700 MB boş.')", "Not enough space: about 5.3 GB needed, 700 MB free.");
          same("fromServer('Bağlantı koptu, 12 sn sonra yeniden denenecek (1/3)')", "Connection lost, trying again in 12 s (1/3)");
          same("fromServer('node çalışmadı: x')", "node did not run: x");
          same("fromServer('Some site error (tam değil)')", "Some site error (tam değil)");
          same("fromServer(undefined)", undefined);
          same("fromServer('Dönüştürülemedi: bilinmeyen hata')", "Could not convert: unknown error");
          same("fromServer('ERROR [gizlendi]: [yol] x')", "ERROR [hidden]: [path] x");
          same("fromServer('ERROR [gizlendi]')", "ERROR [gizlendi]", "tr");
          same("fallbackTitle('Adsız')", "Untitled");
          same("fallbackTitle('12. öğe')", "Item 12");
          same("fallbackTitle('12. öğe')", "12. öğe", "tr");
          same("fallbackTitle('Fizik 3. öğe') + fallbackTitle('Liste') + fallbackTitle('var')", "Fizik 3. öğeListevar"); // sitenin kendi başlıkları
          same("fallbackTitle('Liste', true)", "Playlist");
        """
        run = subprocess.run(["node", "-e", script, str(WEB / "i18n.js")], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(run.returncode, 0, run.stderr)


if __name__ == "__main__":
    unittest.main()
