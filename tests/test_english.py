import re
from pathlib import Path
import unittest


class EnglishDistribution(unittest.TestCase):
    def test_bundled_text(self):
        root = Path(__file__).resolve().parents[1]
        files = [root / 'tomospace']
        for pattern in ('*.py', '*.html', '*.js', '*.cmd', '*.sh', '*.txt', '*.md'):
            files.extend(root.glob(pattern))
        for folder in ('src', 'outputs', 'docs', 'scripts'):
            files.extend(p for p in (root / folder).rglob('*') if p.is_file()
                         and p.suffix in {'.js', '.mjs', '.ts', '.html', '.css', '.md', '.py', '.cjs'})
        for path in files:
            with self.subTest(file=path.relative_to(root)):
                self.assertIsNone(re.search(
                    r'[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\U00020000-\U000323af]',
                    path.read_text(encoding='utf-8')))
