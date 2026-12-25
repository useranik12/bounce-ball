export const templates = [{"id":"default-single","type":"single","name":"Post","priority":-1,"content":{"include":[{"on":"all","ids":null}],"exclude":[]}},{"id":"default-archive","type":"archive","name":"Posts","priority":-1,"content":{"include":[{"on":"all","ids":null}],"exclude":[]}}];

export const lists = {
  "default-archive:list": () => import("./1.js"),
  "default-archive:category": () => import("./2.js"),
  "default-archive:tag": () => import("./3.js")
};
