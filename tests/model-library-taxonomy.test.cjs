const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const box=vm.createContext({document:{querySelectorAll(){return []}}});
for(const file of ['site/radar-ui.js','site/radar-models.js']) vm.runInContext(fs.readFileSync(file,'utf8'),box,{filename:file});
const category=(id,category,c,extra={})=>box.modelLibraryCategoryMatches({id,category,...extra},c);
assert.equal(category('happyoyster','video','world'),true);
assert.equal(category('happyoyster','video','video'),false);
assert.equal(category('happywan','video','video'),true);
assert.equal(category('happywan','video','world'),false);
assert.equal(category('seed3d','3d','world'),false);
assert.equal(category('seed3d','3d','3d'),true);
assert.equal(category('lyria','music','music'),true);
for(const id of ['qwen-audio-realtime','fish-audio-realtime','gpt-live','seed-realtime']) {
  assert.equal(category(id,'audio','speech'),true);
  assert.equal(category(id,'audio','audio-other'),false);
  assert.equal(category(id,'audio','audio'),true);
}
assert.equal(category('seed-audio','audio','sfx'),true);
assert.equal(category('mirelo-sfx','audio','sfx'),true);
assert.equal(category('eleven-sfx','audio','sfx'),true);
assert.equal(category('typical','audio','audio-other'),true);
assert.equal(category('tts','tts','speech'),true);
assert.match(box.modelLibraryCategoryTabs('world'),/世界模型/);
assert.match(box.modelLibraryCategoryTabs('world'),/aria-pressed="true" data-model-cat="world"/);
assert.match(box.modelLibraryAudioTabs('sfx'),/aria-pressed="true" data-model-cat="sfx"/);
console.log('model-library taxonomy checks passed');
