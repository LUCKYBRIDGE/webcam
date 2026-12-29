const release = 'workspace-20261226-r2';
export const sources = [
  ['activity-access.js','activity-access.js'],
  ['index.html', 'index.html'],
  ['workspace-20261229-r1/style.css','style.css'],
  ...['app.js', 'hub.js', 'materials.js', 'mirror.js', 'workspace-ui.js'].map(name => [release + '/' + name, name]),
  ...['knolquiz-mark.svg', 'knolstory-mark.svg', 'knolart-mark.svg', 'nolprint-mark-pink.png', 'nolsaju-mark.svg']
    .map(name => [release + '/' + name, '../assets/shortcuts/' + name])
];
