// The welcome screen the shop owner can change (Settings → Welcome Screen).
// Kept in the user-data folder because it is needed before the server starts.
const fs = require('fs');
const path = require('path');
const { app, ipcMain } = require('electron');

const file = (name) => path.join(app.getPath('userData'), name);
const BUNDLED = path.join(__dirname, 'splash', 'welcome.png');
const imagePath = () => (fs.existsSync(file('welcome.png')) ? file('welcome.png') : BUNDLED);

function config() {
  try {
    return { enabled: true, seconds: 4, ...JSON.parse(fs.readFileSync(file('welcome.json'), 'utf8')) };
  } catch {
    return { enabled: true, seconds: 4 };
  }
}

const current = () => ({
  ...config(),
  custom: imagePath() !== BUNDLED,
  image: `data:image/png;base64,${fs.readFileSync(imagePath()).toString('base64')}`,
});

function register() {
  ipcMain.handle('rsoln:welcome-get', () => current());
  ipcMain.handle('rsoln:welcome-save', (_e, { image, enabled, seconds } = {}) => {
    if (image) {
      const match = /^data:image\/png;base64,(.+)$/.exec(image);
      if (match) fs.writeFileSync(file('welcome.png'), Buffer.from(match[1], 'base64'));
    }
    fs.writeFileSync(file('welcome.json'), JSON.stringify({
      enabled: !!enabled, seconds: Math.min(15, Math.max(1, Number(seconds) || 4)),
    }));
    return current();
  });
  ipcMain.handle('rsoln:welcome-reset', () => {
    fs.rmSync(file('welcome.png'), { force: true });
    return current();
  });
}

module.exports = { register, config, imagePath };
