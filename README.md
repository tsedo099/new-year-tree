# New Year tree

The New Year portfolio of **Sevjid “Yuri” Tserendondov**, a junior full-stack developer from Ulaanbaatar.

The whole page is one 3D fir tree. You scroll down from the star, and three web apps hang on the branches as glass baubles:

- **Linksy**, a social network ([code](https://github.com/tsedo099/linksy))
- **Nulmis**, a chat platform built with a team ([code](https://github.com/tsedo099/nulmis))
- **Dragon Dance**, a restaurant system built with a team ([code](https://github.com/tsedo099/DRAGON-DANCE-RESTAURANT))

The baubles show real screens from the apps. The names, orders and numbers in them are sample data.

## Try it

- Click a small picture to change what a bauble shows, or click the bauble to see the screen full size.
- **Lights off** leaves only the lights on the tree.
- Copy the email at the bottom to open the present.
- The clock counts down to New Year in Ulaanbaatar.

## Run it

Open `index.html` in a browser. There is nothing to install or build.

## How it is made

Plain HTML, CSS and JavaScript, with [Three.js](https://threejs.org) (r160, MIT license, included in `js/vendor`).

| File | What it holds |
| --- | --- |
| `index.html` | the text |
| `css/style.css` | the layout and colours of the text |
| `js/main.js` | the tree, the camera and the countdown |
| `js/pictures.js` | the pictures inside the 3D scene, stored as text so the page also works without a server |

If the visitor prefers reduced motion, the snow and fireworks stay off. If 3D is not available, the page shows the text and the photo without the tree.
