const release = 'workspace-20261226-r2';
export const sources = [
  ...['service-recommend.js', 'service-marks/art.svg', 'service-marks/art.webp', 'service-marks/manito.svg', 'service-marks/manito.webp', 'service-marks/print.png', 'service-marks/print.webp', 'service-marks/rollingpaper.svg', 'service-marks/rollingpaper.webp', 'service-marks/story.svg', 'service-marks/story.webp'].map(file => [file, file]),
  ['activity-access.js','activity-access.js'],
  ['index.html', 'index.html'],
  ['workspace-20261229-r1/style.css','style.css'],
  ...['app.js', 'hub.js', 'materials.js', 'mirror.js', 'workspace-ui.js'].map(name => [release + '/' + name, name]),
  ...['knolquiz-mark.svg', 'knolstory-mark.svg', 'knolart-mark.svg', 'nolprint-mark-pink.png', 'nolsaju-mark.svg']
    .map(name => [release + '/' + name, '../assets/shortcuts/' + name])
];
