/** The demo phone's app icons (assets/app-icons), as text for a script to hold. Writes made/icons.json. */
const fs = require('fs');
const path = require('path');

const folder = path.join(__dirname, '../../assets/app-icons');
const icons = fs.readdirSync(folder).filter((name) => name.endsWith('.svg')).sort();
fs.writeFileSync(path.join(__dirname, 'made/icons.json'), JSON.stringify(
  Object.fromEntries(icons.map((name) => [name.slice(0, -4), fs.readFileSync(path.join(folder, name), 'utf8').replace(/\n\s*/g, '')])),
));
