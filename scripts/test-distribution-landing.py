from html.parser import HTMLParser
from pathlib import Path
import unittest

class Page(HTMLParser):
    def __init__(self): super().__init__(); self.links=[]; self.tags=[]; self.icons=[]
    def handle_starttag(self,tag,attrs):
        self.tags.append(tag)
        if tag=='svg': self.icons.append(dict(attrs))
        if tag=='a': self.links.append(dict(attrs).get('href'))

class LandingTests(unittest.TestCase):
    def test_inert_landing(self):
        html=(Path(__file__).resolve().parents[1]/'apps/distribution-web/index.html').read_text()
        page=Page();page.feed(html)
        self.assertEqual(set(page.links),{'https://isusupro.lightworldtech.com/','https://isusu-demo.lightworldtech.com/','/downloads/isusupro/manifest.json','https://isusupro.lightworldtech.com/downloads/'})
        self.assertFalse(set(page.tags)&{'script','form','input','iframe','object'})
        self.assertEqual(html.count('Not yet available'),5)
        self.assertIn('Commercial release not published',html)
        self.assertIn('noindex,nofollow',html)
        self.assertIn('/distribution.css',html)
        self.assertEqual(len(page.icons),6)
        self.assertEqual({i['class'] for i in page.icons},{'platform-icon windows','platform-icon macos','platform-icon linux','platform-icon android','platform-icon ios','action-icon'})
        for i in page.icons:
            self.assertEqual(i['aria-hidden'],'true')
            self.assertEqual(i['focusable'],'false')
        self.assertFalse(set(page.tags)&{'image','use','foreignobject'})

if __name__=='__main__':unittest.main()
