import * as X from "./expr.js";

// What the tags that are expressions show on the pages that carry them (docs/export-runtime.md).
const pages = {
  "content/pages/content-post.js": {
    fixed: X.revive("{\"page\":{\"id\":\"default-single\",\"status\":\"published\",\"createdBy\":\"\",\"createdAt\":\"\",\"updatedAt\":\"\",\"publishedAt\":\"2026-12-25T21:45:31.979Z\",\"categories\":\"\",\"tags\":\"\",\"name\":\"Post\",\"route\":\"/[slug]\"},\"template\":{},\"env\":{\"mode\":\"live\"},\"appDetails\":{\"name\":\"KAIkjgjjh\",\"moto\":\"Create Beyond Imagination\",\"version\":\"1.0.0\",\"url\":\"https://a.example\",\"login\":\"https://a.example/login\",\"home\":\"https://a.example/\",\"uiMode\":\"light\",\"theme\":\"Main\",\"themes\":[\"Main\"]},\"const\":{}}"),
    types: {"slug":{"t":"string","l":false}},
    table: {

    }
  },
  "content/pages/content-list.js": {
    fixed: X.revive("{\"page\":{\"id\":\"default-archive:list\",\"status\":\"published\",\"createdBy\":\"\",\"createdAt\":\"\",\"updatedAt\":\"\",\"publishedAt\":\"2026-12-25T21:45:31.979Z\",\"categories\":\"\",\"tags\":\"\",\"name\":\"Blog\",\"route\":\"/\"},\"template\":{},\"env\":{\"mode\":\"live\"},\"appDetails\":{\"name\":\"KAIkjgjjh\",\"moto\":\"Create Beyond Imagination\",\"version\":\"1.0.0\",\"url\":\"https://a.example\",\"login\":\"https://a.example/login\",\"home\":\"https://a.example/\",\"uiMode\":\"light\",\"theme\":\"Main\",\"themes\":[\"Main\"]},\"const\":{}}"),
    types: {},
    table: {

    }
  },
  "content/pages/content-category.js": {
    fixed: X.revive("{\"page\":{\"id\":\"default-archive:category\",\"status\":\"published\",\"createdBy\":\"\",\"createdAt\":\"\",\"updatedAt\":\"\",\"publishedAt\":\"2026-12-25T21:45:31.979Z\",\"categories\":\"\",\"tags\":\"\",\"name\":\"Blog\",\"route\":\"/[slug]\"},\"template\":{},\"env\":{\"mode\":\"live\"},\"appDetails\":{\"name\":\"KAIkjgjjh\",\"moto\":\"Create Beyond Imagination\",\"version\":\"1.0.0\",\"url\":\"https://a.example\",\"login\":\"https://a.example/login\",\"home\":\"https://a.example/\",\"uiMode\":\"light\",\"theme\":\"Main\",\"themes\":[\"Main\"]},\"const\":{}}"),
    types: {"slug":{"t":"string","l":false}},
    table: {

    }
  },
  "content/pages/content-tag.js": {
    fixed: X.revive("{\"page\":{\"id\":\"default-archive:tag\",\"status\":\"published\",\"createdBy\":\"\",\"createdAt\":\"\",\"updatedAt\":\"\",\"publishedAt\":\"2026-12-25T21:45:31.979Z\",\"categories\":\"\",\"tags\":\"\",\"name\":\"Blog\",\"route\":\"/[slug]\"},\"template\":{},\"env\":{\"mode\":\"live\"},\"appDetails\":{\"name\":\"KAIkjgjjh\",\"moto\":\"Create Beyond Imagination\",\"version\":\"1.0.0\",\"url\":\"https://a.example\",\"login\":\"https://a.example/login\",\"home\":\"https://a.example/\",\"uiMode\":\"light\",\"theme\":\"Main\",\"themes\":[\"Main\"]},\"const\":{}}"),
    types: {"slug":{"t":"string","l":false}},
    table: {

    }
  }
};

const scopes = new WeakMap();

export const calcFor = (key) => {
  const page = pages[key];
  const scopeOf = (at, facts, params, user) => {
    let scope = scopes.get(params);
    if (!scope) {
      scope = X.scopeFor(page.fixed, page.types, at, facts, params, user);
      scopes.set(params, scope);
    }
    return scope;
  };
  const calc = (name, at, facts, params, user) =>
    Object.hasOwn(page.table, name) ? X.show(page.table[name], scopeOf(at, facts, params, user)) : "";
  calc.value = (name, at, facts, params, user) =>
    Object.hasOwn(page.table, name) ? X.valueOfTag(page.table[name], scopeOf(at, facts, params, user)) : undefined;
  calc.holds = X.holds;
  return calc;
};
