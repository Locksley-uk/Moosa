"""Rebuild index.html from the design source in project/Main.dc.html."""
src = open('project/Main.dc.html').read()
src = src.replace('<script src="./support.js"></script>',
                  '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
                  '<script src="vendor/morphdom-umd.min.js"></script>\n<script src="runtime.js"></script>')
src = src.replace('<x-dc>', '<template id="dc-tpl">').replace('</x-dc>', '</template>')
open('index.html', 'w').write(src)
print('index.html written')
