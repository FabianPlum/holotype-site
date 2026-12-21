# Holotype website

The page for the Holotype paper release, with three interactive demos. It is a plain static site. GitHub Pages can serve the folder as it is, and no build step runs on the server.

The site: https://fabianplum.github.io/holotype-site/

Code of the project: https://github.com/FabianPlum/Holotype

The page is a draft. Text and figures may still change, and while it is a draft it asks search engines not to list it.

## What is here

| Path | Content |
|---|---|
| `index.html` | The page. Text, figures and the data behind the charts. |
| `assets/` | Style sheet, script and images of the page. |
| `demos/scan-to-model/` | Animation of the build half, from scan to shape model. |
| `demos/morph-parade/` | All 527 ants of the shape model, walking and morphing. |
| `demos/motion-capture/` | 3D replays of the trained networks on held-out video. |
| `.nojekyll` | Tells GitHub Pages to serve the files untouched. |
| `.gitattributes` | Keeps every file byte for byte on any system. |

## Look at it on your own machine

```
python -m http.server 8000
```

Then open http://localhost:8000/ in a browser. The demos need WebGL.

## Where the numbers come from

The page is generated. Every number in its text and every chart is filled in from the result files of the paper by a build script, so the files here should not be edited by hand. Change the sources and build again.

## Credits and terms

- Ant scans from AntScan, CC BY 4.0, https://doi.org/10.1038/s41592-026-03005-0
- Ant models by the artist tunosemi, used with permission.
- The ant template, the shape models and the surfaces shown in the demos are for research use only.
- The code of the project is under the MIT licence. The terms for the content of this site are not settled yet.

The demos load three.js from cdnjs and typefaces from Google Fonts.
