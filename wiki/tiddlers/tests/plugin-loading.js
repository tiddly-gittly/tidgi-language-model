/*\
title: $:/tests/tidgi-language-model/plugin-loading.js
type: application/javascript
tags: [[$:/tags/test-spec]]
\*/

describe('TidGi Language Model plugin loading', function() {
  const plugin = '$:/plugins/linonetwo/tidgi-language-model';

  it('keeps the React library behind the browser widget entry point', function() {
    expect($tw.wiki.getTiddler(plugin).fields.dependents).toContain('$:/plugins/linonetwo/tw-react');
    expect($tw.wiki.getTiddler(plugin + '/components.js').fields['module-type']).toBe('library');
    expect($tw.wiki.getTiddler(plugin + '/widget.js').fields['module-type']).toBe('widget');
    if (!$tw.browser) {
      const widgets = $tw.modules.execute(plugin + '/widget.js');
      expect(widgets.memeloopAgentChat).toBeUndefined();
      expect(widgets.memeloopRelatedChats).toBeUndefined();
    }
  });

  it('registers the full chat, sidebar and related-conversation template as shadows', function() {
    const sidebar = plugin + '/SidebarTab';
    const related = plugin + '/RelatedChats';
    for (const title of ['MemeLoop Agent', sidebar, related]) {
      expect($tw.wiki.isShadowTiddler(title)).toBe(true);
    }
    expect($tw.wiki.getTiddlerText('MemeLoop Agent')).toContain('<$memeloopAgentChat mode="full"');
    expect($tw.wiki.getTiddler(sidebar).fields.tags).toContain('$:/tags/SideBar');
    expect($tw.wiki.getTiddlerText(sidebar)).toContain('<$memeloopAgentChat mode="sidebar"');
    expect($tw.wiki.getTiddler(related).fields.tags).toContain('$:/tags/ViewTemplate');
  });
});
