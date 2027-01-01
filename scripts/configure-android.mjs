import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_MAIN = path.join(ROOT, 'android', 'app', 'src', 'main');
const NATIVE_DIR = path.join(ROOT, 'android-native');

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source directory: ${src}`);
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function patchManifest() {
  const manifestPath = path.join(ANDROID_MAIN, 'AndroidManifest.xml');
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.VIBRATE',
    'android.permission.WAKE_LOCK',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    'android.permission.USE_FULL_SCREEN_INTENT',
  ];

  const missingPerms = permissions.filter((p) => !xml.includes(`android:name="${p}"`));
  if (missingPerms.length > 0) {
    const permBlock = missingPerms
      .map((p) => `    <uses-permission android:name="${p}" />`)
      .join('\n');
    const appIdx = xml.indexOf('<application');
    if (appIdx === -1) throw new Error('Could not find <application in AndroidManifest.xml');
    xml = xml.slice(0, appIdx) + permBlock + '\n\n    ' + xml.slice(appIdx);
  }

  // Add showWhenLocked and turnScreenOn to MainActivity
  const activityRe = /<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>/s;
  const match = xml.match(activityRe);
  if (!match) {
    throw new Error('Could not find MainActivity <activity> tag in AndroidManifest.xml');
  }
  let tag = match[0];
  if (!tag.includes('android:showWhenLocked=')) {
    tag = tag.replace(/>$/, '\n            android:showWhenLocked="true">');
  }
  if (!tag.includes('android:turnScreenOn=')) {
    tag = tag.replace(/>$/, '\n            android:turnScreenOn="true">');
  }
  if (tag.includes('android:windowSoftInputMode=')) {
    tag = tag.replace(/android:windowSoftInputMode="[^"]*"/, 'android:windowSoftInputMode="adjustResize"');
  } else {
    tag = tag.replace(/>$/, '\n            android:windowSoftInputMode="adjustResize">');
  }
  xml = xml.replace(activityRe, tag);

  // Register RestAlarmReceiver and RestAlarmService
  const components = [];
  if (!xml.includes('android:name=".RestAlarmReceiver"')) {
    components.push(`        <receiver android:name=".RestAlarmReceiver" android:exported="false" />`);
  }
  if (!xml.includes('android:name=".RestAlarmService"')) {
    components.push(
      `        <service\n            android:name=".RestAlarmService"\n            android:exported="false"\n            android:foregroundServiceType="mediaPlayback" />`
    );
  }
  if (components.length > 0) {
    const closeIdx = xml.lastIndexOf('</application>');
    if (closeIdx === -1) throw new Error('Could not find </application> in AndroidManifest.xml');
    xml = xml.slice(0, closeIdx) + components.join('\n') + '\n    ' + xml.slice(closeIdx);
  }

  // Verify all required injections
  for (const p of permissions) {
    if (!xml.includes(`android:name="${p}"`)) {
      throw new Error(`Manifest verification failed for permission: ${p}`);
    }
  }
  for (const required of [
    'android:showWhenLocked="true"',
    'android:turnScreenOn="true"',
    'android:windowSoftInputMode="adjustResize"',
    'android:name=".RestAlarmReceiver"',
    'android:name=".RestAlarmService"',
    'android:foregroundServiceType="mediaPlayback"',
  ]) {
    if (!xml.includes(required)) {
      throw new Error(`Manifest verification failed for: ${required}`);
    }
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('Patched AndroidManifest.xml successfully.');
}

function patchStyles() {
  const stylesPath = path.join(ANDROID_MAIN, 'res', 'values', 'styles.xml');
  if (!fs.existsSync(stylesPath)) {
    console.warn('styles.xml not found, skipping.');
    return;
  }
  let xml = fs.readFileSync(stylesPath, 'utf8');

  for (const styleName of ['AppTheme.NoActionBarLaunch', 'AppTheme.NoActionBar']) {
    const re = new RegExp(`(<style\\s+name="${styleName.replace(/\./g, '\\.')}"[^>]*>)([\\s\\S]*?)(</style>)`);
    if (re.test(xml)) {
      xml = xml.replace(re, (_, open, body, close) => {
        let updated = body;
        if (updated.includes('name="android:windowBackground"')) {
          updated = updated.replace(
            /<item\s+name="android:windowBackground">[\s\S]*?<\/item>/,
            `<item name="android:windowBackground">${styleName === 'AppTheme.NoActionBarLaunch' ? '@color/splash_bg' : '@android:color/black'}</item>`
          );
        } else {
          updated += `        <item name="android:windowBackground">${styleName === 'AppTheme.NoActionBarLaunch' ? '@color/splash_bg' : '@android:color/black'}</item>\n    `;
        }
        if (styleName === 'AppTheme.NoActionBarLaunch' && updated.includes('name="android:background"')) {
          updated = updated.replace(
            /<item\s+name="android:background">[\s\S]*?<\/item>/,
            '<item name="android:background">@color/splash_bg</item>'
          );
        }
        return `${open}${updated}${close}`;
      });
    }
  }

  fs.writeFileSync(stylesPath, xml, 'utf8');
  console.log('Patched styles.xml successfully.');
}

function patchBuildGradle() {
  const gradlePath = path.join(ROOT, 'android', 'app', 'build.gradle');
  let gradle = fs.readFileSync(gradlePath, 'utf8');

  const versionCode = Number.parseInt(process.env.VERSION_CODE || '1', 10);
  const versionName = process.env.VERSION_NAME || '1.0.0';
  if (!Number.isFinite(versionCode) || versionCode < 1) {
    throw new Error(`Invalid VERSION_CODE: ${process.env.VERSION_CODE}`);
  }

  if (!/\bversionCode\s+\d+/.test(gradle)) {
    throw new Error('Could not find versionCode in android/app/build.gradle');
  }
  gradle = gradle.replace(/\bversionCode\s+\d+/, `versionCode ${versionCode}`);

  if (!/\bversionName\s+"[^"]*"/.test(gradle)) {
    throw new Error('Could not find versionName in android/app/build.gradle');
  }
  gradle = gradle.replace(/\bversionName\s+"[^"]*"/, `versionName "${versionName}"`);

  if (!gradle.includes('signingConfigs')) {
    const signingBlock = `
    signingConfigs {
        release {
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storeType "PKCS12"
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
`;
    const androidBlockRe = /(android\s*\{)/;
    if (!androidBlockRe.test(gradle)) {
      throw new Error('Could not find android { block in android/app/build.gradle');
    }
    gradle = gradle.replace(androidBlockRe, `$1${signingBlock}`);
  }

  if (!gradle.includes('signingConfig signingConfigs.release')) {
    const releaseBlockRe = /(buildTypes\s*\{\s*release\s*\{)/s;
    if (!releaseBlockRe.test(gradle)) {
      throw new Error('Could not find buildTypes { release { block in android/app/build.gradle');
    }
    gradle = gradle.replace(
      releaseBlockRe,
      `$1\n            if (System.getenv("ANDROID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`
    );
  }

  for (const required of [
    `versionCode ${versionCode}`,
    `versionName "${versionName}"`,
    'signingConfigs',
    'signingConfig signingConfigs.release',
  ]) {
    if (!gradle.includes(required)) {
      throw new Error(`build.gradle verification failed for: ${required}`);
    }
  }

  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(`Patched android/app/build.gradle (versionCode=${versionCode}, versionName=${versionName}).`);
}

function main() {
  copyDirRecursive(path.join(NATIVE_DIR, 'java'), path.join(ANDROID_MAIN, 'java'));
  copyDirRecursive(path.join(NATIVE_DIR, 'res'), path.join(ANDROID_MAIN, 'res'));
  console.log('Copied android-native overlay files.');
  patchManifest();
  patchStyles();
  patchBuildGradle();
}

main();
