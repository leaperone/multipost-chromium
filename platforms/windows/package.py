#!/usr/bin/env python3
# -*- coding: utf-8 -*-

# Copyright (c) 2018 The ungoogled-chromium Authors. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.
"""
MultiPost Chromium packaging script for Microsoft Windows
"""

import sys
if sys.version_info.major < 3:
    raise RuntimeError('Python 3 is required for this script.')

from pathlib import Path
import shutil

_ROOT_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _ROOT_DIR.parent.parent
_KERNEL_DIR = _REPO_ROOT / 'ungoogled-chromium'

sys.path.insert(0, str(_KERNEL_DIR / 'utils'))
import filescfg
from _common import ENCODING, get_chromium_version
sys.path.pop(0)


def main():
    """Package the x64 installer and portable build."""
    build_outputs = _ROOT_DIR / 'build/src/out/Default'
    revision = (_KERNEL_DIR / 'revision.txt').read_text(encoding=ENCODING).strip()
    name = f'multipost-chromium-{get_chromium_version()}-{revision}-windows_x64'
    shutil.copyfile(build_outputs / 'mini_installer.exe', _ROOT_DIR / 'build' / f'{name}_installer.exe')

    timestamp = None
    try:
        with open(_ROOT_DIR / 'build/src/build/util/LASTCHANGE.committime', 'r') as ct:
            timestamp = int(ct.read())
    except FileNotFoundError:
        pass

    output = _ROOT_DIR / 'build' / f'{name}.zip'

    excluded_files = set([
        Path('mini_installer.exe'),
        Path('mini_installer_exe_version.rc'),
        Path('setup.exe'),
        Path('chrome.packed.7z'),
    ])
    files_generator = filescfg.filescfg_generator(
        _ROOT_DIR / 'build/src/chrome/tools/build/win/FILES.cfg',
        build_outputs, '64bit', excluded_files)
    filescfg.create_archive(
        files_generator, tuple(), build_outputs, output, timestamp)

if __name__ == '__main__':
    main()
