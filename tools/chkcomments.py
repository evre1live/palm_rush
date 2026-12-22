#!/usr/bin/env python3
"""Комментарий // посреди строки глотает код после себя (одна и та же ошибка не раз). Проверяет добавленные строки перед коммитом:
    python3 tools/chkcomments.py      пусто — чисто; иначе — места, где после // похоже на код"""
import re, subprocess
bad = 0
for l in subprocess.run(['git', 'diff', '-U0', 'HEAD', '--', 'src', 'test'], capture_output=True, text=True).stdout.split('\n'):
    if not l.startswith('+') or l.startswith('+++'): continue
    for m in re.finditer(r'(?<![:\'"`])//(.*)$', l):
        if l[1:m.start()].strip() and re.search(r'(?:^|[\s;)}])(?:const |let |if \(|for \(|return |[A-Za-z_$][\w$.\[\]]*(?: [-+*/]?= |\([^а-яё]*\);))', m.group(1)) and ';' in m.group(1): bad += 1; print(l[max(0, m.start() - 70):m.start() + 150].strip()); break
raise SystemExit(1 if bad else 0)
