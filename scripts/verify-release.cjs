const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { expo } = require('../app.config.js');

// 只输出包摘要、版本和构建号，避免把包内完整配置写入公开日志。
const file = process.argv[2];
const android = file.endsWith('.aab');
const entry = android ? 'base/assets/app.config' : 'Payload/*.app/EXConstants.bundle/app.config';
console.log('SHA-256:', createHash('sha256').update(readFileSync(file)).digest('hex'));
let config;
try {
  config = JSON.parse(execFileSync('unzip', ['-p', file, entry], { encoding: 'utf8' }));
} catch {
  throw new Error('无法读取安装包中的 Expo 配置');
}
const id = android ? config.android?.package : config.ios?.bundleIdentifier;
const build = android ? config.android?.versionCode : config.ios?.buildNumber;
if (id !== 'com.petportrait.ai' || config.version !== expo.version || String(build) !== process.env.GITHUB_RUN_NUMBER) {
  throw new Error('应用标识、版本或构建号与预期不符，停止提交');
}
if (Object.hasOwn(config.extra ?? {}, 'arkApiKey')) throw new Error('禁止将生成密钥打包到客户端');
console.log('已验证安装包配置', id, config.version, build);
