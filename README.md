rpg-cards
=========

RPG spell/item/monster card generator

Preview
=======

Click [here](https://mephitrpg.github.io/rpg-cards/) for a live preview of this generator.

Documentation
=============

Click [here](https://mephitrpg.github.io/rpg-cards/documentation.html) to read the documentation.

Forum
=====

Click [here](https://github.com/mephitrpg/rpg-cards/discussions) for project updates or to start a discussion.


Installation and Updating
=========================

This project consists almost exclusively of static HTML/CSS/JavaScript files, but it needs to be build at least one time to work.

The build will update /generator/icons folder with content from:
- The [game-icons](http://game-icons.net) project.
- Fonts from the [gameicons-font](https://seiyria.com/gameicons-font) project.
- And any .png or .svg files you have added to ./resources/custom-icons (you must build the project and refresh the page in the browser in order to use them).

To setup or update this project:

1. Checkout this GIT repository
2. Make sure you have [Node.js](https://nodejs.org/) installed. The Node installation usually bundles the `npm` command-line interface. We strongly recommend using a Node version manager like [nvm](https://github.com/nvm-sh/nvm) to install Node.js and npm.
3. Open the Terminal (or Command Prompt for Windows)
4. Go to the repository folder
4. Run `npm install` (Node.js 22.18 or later is required; the deployment workflow uses Node.js 24)

To build this project:

- Run `npm run build`

The build downloads the gameicons-font generator at a fixed revision, installs its dependencies, and builds the font from the current Game Icons archive with CLIP disabled. This requires network access and can take several minutes. Run `npm run build:fonts` to rebuild only the font.

The generator uses the lockfile in `resources/tools/gameicons-font.package-lock.json` and a `glob` override to avoid vulnerable upstream dependencies. Update the generator revision, override, and lockfile together when upgrading it.

To lanunch the generator locally on your browser:

- Run `npm start` to run the local HTTP server, then open one of the indicated URLs (e.g. http://localhost:8080) in your browser. Please use localhost instead of other aliases, since it is treated as a [secure context](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts). This enables access to more advanced JavaScript features.

To deply the generator into a website:

- Deploy the content of the `./generator` folder to your server (i.e. using an FTP client)

Support
=======

[Robert](https://github.com/crobi), the original author, is no longer maintaining the project. It is now maintained by [jure](https://github.com/mephitrpg) in his spare time, so updates may be infrequent.
Replies to questions, requests, and bug reports may also take some time.

Cloud integration
=================

The hosted generator can support Dropbox without using a shared Dropbox app. Each
user can create and configure their own Dropbox app, then connect it from the
generator. This keeps each user's Dropbox authorization separate.

FAQ
=====================

- What browsers are supported?
  - A modern browser (Chrome, Edge, Safari).
  - IE and Firefox are not supported (Firefox due to privacy concerns).
- Cards are generated without icons and background colors, what's wrong?
  - Enable printing backround images in your browser print dialog
- The layout of the cards is broken (e.g., cards are placed outside the page), what's wrong?
  - Check your page size, card size, and cards/page settings. If you ask the generator to place 4x4 poker-sized cards on a A4 paper, they won't fit and they will overflow the page.

License
=======

This generator is provided under the terms of the MIT License.

Icons are made by various artists, available at [http://game-icons.net](http://game-icons.net).
They are provided under the terms of the Creative Commons 3.0 BY license.
