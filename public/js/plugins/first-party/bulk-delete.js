/*
 * First-party plugin: bulk delete in the daily log's select mode. It contributes the `selectActions` item that draws the Delete button
 * of the select bar. Switched off, the bar has no Delete button. The delete confirm and the delete loop stay in
 * log/select/confirm.js and log/select/remove.js, which are only called when the action runs.
 * Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Asks first with the count, then removes the picked entries. ctx: { entries, host, done(failed) }. */
  function run(ctx) {
    var L = window.BujoLog;
    L.select.confirm.open({
      count: ctx.entries.length,
      onConfirm: function () { L.select.remove.removeAll(ctx.entries, ctx.host).then(ctx.done); }
    });
  }

  /** The Delete button. Its label is a getter, read when the bar is drawn: a page without the log copy can load this file. */
  function deleteAction() {
    return {
      id: 'bujo.bulk-delete.delete', order: 10, testid: 'select-delete', run: run,
      get label() { var L = window.BujoLog; return L && L.copy ? L.copy.select.remove : P.copy.bulkDelete.name; }
    };
  }

  P.registry.register({
    manifest: {
      id: 'bujo.bulk-delete',
      name: P.copy.bulkDelete.name,
      version: 1,
      description: P.copy.bulkDelete.description,
      permissions: [],
      contributes: { selectActions: [deleteAction()] }
    }
  });
})();
