# Your own fonts

Font files you put here (`.woff2`, `.woff`, `.otf`, `.ttf`) are added to `css/fonts.css` by
`npm install` (or `node scripts/build-fonts.js`), with the file name as the font's name:
`Rische.otf` becomes `'Rische'`.

The files stay out of git (fonts usually can't be shared). The Nursery presets use Rische
when it is here, else Jost.
