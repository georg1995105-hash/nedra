import { access, cp, mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    platform: { type: 'string', default: 'standalone' },
    'project-id': { type: 'string' },
    'public-token': { type: 'string' },
    'test-mode': { type: 'boolean', default: false },
  },
});

const config = {
  platform: values.platform,
  projectId: values['project-id'] ?? '',
  publicToken: values['public-token'] ?? '',
  testMode: values['test-mode'],
};

if (!['standalone','gamepush'].includes(config.platform)) throw new Error('Unsupported platform');
if (config.platform === 'gamepush' && (!/^[1-9]\d*$/.test(config.projectId) || !config.publicToken.trim())) {
  throw new Error('GamePush builds require --project-id and --public-token');
}
if (config.platform === 'standalone' && (config.projectId || config.publicToken || config.testMode)) {
  throw new Error('GamePush credentials and test mode require --platform=gamepush');
}

await mkdir('dist',{ recursive:true });
for (const path of ['index.html','assets','src']) {
  await cp(path,'dist/' + path,{ recursive:true });
}
await writeFile('dist/platform.json',JSON.stringify(config) + '\n');
await access('dist/index.html');
console.log(`Built NEDRA for ${config.platform}${config.testMode ? ' (sandbox only)' : ''} in dist/`);
