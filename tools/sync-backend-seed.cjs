// Copies HEADERS and SEED from v2/core.js into backend/Code.gs, so the app and setup() agree.
// Run: node tools/sync-backend-seed.cjs
const fs = require('fs');
const path = require('path');
const C = require('../v2/core.js');
const file = path.join(__dirname, '..', 'backend', 'Code.gs');
const fmtTabs = obj => '{\n' + Object.keys(obj).map(k => '  ' + k + ': ' + JSON.stringify(obj[k])).join(',\n') + '\n}';
const fmtSeed = obj => '{\n' + Object.keys(obj).map(k => '  ' + k + ': [\n' + obj[k].map(r => '    ' + JSON.stringify(r)).join(',\n') + '\n  ]').join(',\n') + '\n}';
let src = fs.readFileSync(file, 'utf8');
src = src.replace(/\/\*HEADERS\*\/[\s\S]*?\/\*END\*\//, '/*HEADERS*/' + fmtTabs(C.HEADERS) + '/*END*/');
src = src.replace(/\/\*SEED\*\/[\s\S]*?\/\*END\*\//, '/*SEED*/' + fmtSeed(C.SEED) + '/*END*/');
fs.writeFileSync(file, src);
console.log('backend/Code.gs updated');
