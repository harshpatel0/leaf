const path = require('path');

const { leafFor } = require('../../../site/leaf/metro.config');

const shim = (name) => path.join(__dirname, 'shims', name);

/** The website's phone, but its cards are had from the window around it. */
module.exports = leafFor(__dirname, { '@/external/carry': shim('carry.ts'), '@/external/pictureFile': shim('pictureFile.ts') });
