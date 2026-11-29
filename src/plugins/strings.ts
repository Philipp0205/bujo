/** Error text of the server plugin registry. */
export const pluginErrors = {
  badId: "a server plugin needs an id and a name",
  notCore: (id: string) => `server plugin ${id} must be core: the server has no per-user switch yet`,
  duplicateId: (id: string) => `duplicate server plugin id ${id}`,
  duplicate: (what: string, key: string) => `duplicate ${what} ${key}`,
  badParser: (id: string) => `server plugin ${id} has a scan parser of the wrong shape`,
  badSymbol: (id: string) => `server plugin ${id} has a symbol of the wrong shape`,
  badSyncKind: (id: string) => `server plugin ${id} has a sync kind of the wrong shape`,
};
