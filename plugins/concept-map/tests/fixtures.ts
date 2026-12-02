import type { ConceptMap, ConceptMapPayload, MapNode } from "../src/contract.ts";

export const model: ConceptMapPayload = {
  nodes: [
    { id: "g", label: "Full gradient g" },
    { id: "ghat", label: "Minibatch estimate ĝ", aliases: ["minibatch gradient"] },
    { id: "B", label: "Batch size B" },
    { id: "var", label: "Variance of ĝ" },
    { id: "unb", label: "Unbiased: E[ĝ] = g", aliases: ["E[ĝ] = g"] },
  ],
  edges: [
    { from: "ghat", to: "g", label: "estimates" },
    { from: "ghat", to: "var", label: "has" },
    { from: "B", to: "var", label: "shrinks" },
    { from: "ghat", to: "unb", label: "is" },
  ],
};
// Payloads stored before edge aliases were dropped still carry them; grading ignores them.
const stored = (payload: unknown) => payload as ConceptMapPayload;
export const box = (id: string, label: string): MapNode => ({ id, shape: "rectangle", x: 0, y: 0, w: 160, h: 46, label });
// The learner map from the mockups: one wrong box and one wrong arrow.
export const learner: ConceptMap = {
  nodes: [box("a", "Full gradient g"), box("b", "Minibatch estimate ĝ"), box("c", "Batch size B"), box("d", "Variance of ĝ"), box("e", "Bias of ĝ > 0")],
  edges: [
    { from: "b", to: "a", label: "estimates" },
    { from: "b", to: "d", label: "has" },
    { from: "c", to: "d", label: "shrinks" },
    { from: "c", to: "e", label: "reduces" },
  ],
  annotations: [{ type: "text", x: 0, y: 0, text: "Batch size B" }, { type: "stroke", points: [[0, 0], [4, 4]] }],
};

// A real Electron run: the learner reversed "sets size of" and left out "Compute per step".
export const realModel = stored({
  nodes: [
    { id: "full", label: "Full gradient g", aliases: ["full-batch gradient", "g", "true gradient"] },
    { id: "mb", label: "Minibatch gradient g_B", aliases: ["minibatch estimate", "g_B", "minibatch gradient", "ĝ"] },
    { id: "batch", label: "Batch size B", aliases: ["B", "minibatch size", "batch size"] },
    { id: "noise", label: "Noise variance σ²/B", aliases: ["variance", "sigma^2/B", "noise", "σ²/B", "noise std"] },
    { id: "cost", label: "Compute per step", aliases: ["cost per step", "cost", "compute"] },
  ],
  edges: [
    { from: "mb", to: "full", label: "estimates", aliases: ["is unbiased estimate of", "approximates", "is an unbiased estimate of", "is unbiased for"] },
    { from: "batch", to: "mb", label: "sets size of", aliases: ["determines", "sets", "defines", "controls size of"] },
    { from: "mb", to: "noise", label: "has variance", aliases: ["has noise", "variance is", "is noisy with"] },
    { from: "batch", to: "noise", label: "reduces", aliases: ["shrinks", "lowers", "controls", "divides"] },
    { from: "batch", to: "cost", label: "increases", aliases: ["raises", "scales", "drives"] },
  ],
});
export const realAnswer: ConceptMap = {
  nodes: [
    { id: "n1", shape: "rectangle", x: 562, y: 160, w: 230, h: 60, label: "Full gradient g" },
    { id: "n2", shape: "ellipse", x: 272, y: 320, w: 240, h: 70, label: "minibatch estimate" },
    { id: "n3", shape: "ellipse", x: 812, y: 320, w: 200, h: 70, label: "Batch size B" },
    { id: "n4", shape: "rectangle", x: 412, y: 520, w: 200, h: 60, label: "Variance" },
    { id: "n5", shape: "rectangle", x: 812, y: 520, w: 200, h: 60, label: "Bias of ĝ > 0" },
  ],
  edges: [
    { from: "n2", to: "n1", label: "approximates" },
    { from: "n3", to: "n4", label: "shrinks" },
    { from: "n2", to: "n4", label: "has variance" },
    { from: "n2", to: "n3", label: "sets size of" },
    { from: "n3", to: "n5", label: "reduces" },
  ],
  annotations: [
    { type: "text", x: 232, y: 190, text: "reduces noise?" },
    { type: "stroke", points: [[1012, 170], [1012, 170], [1016, 177.2], [1020, 182.6], [1024, 185.0], [1028, 183.6], [1032, 179.0], [1036, 172.1], [1040, 164.7], [1044, 158.6], [1048, 155.3], [1052, 155.6], [1056, 159.4], [1060, 165.8], [1064, 173.2], [1068, 179.9], [1072, 184.1], [1076, 184.8], [1080, 182.0], [1084, 176.2], [1088, 168.9]] },
    { type: "line", from: [182, 640], to: [312, 700], arrow: false },
    { type: "line", from: [1092, 220], to: [1132, 280], arrow: true },
  ],
};

// A real manual test: a correct map that label matching graded 2/3 and 1/4. The payload still has the old edge aliases.
export const browserModel = stored({"nodes": [{"id": "nav", "label": "Navegador", "aliases": ["Browser", "Cliente", "Usuário", "Navegador web", "Chrome"]}, {"id": "dj", "label": "Django", "aliases": ["Servidor Django", "Aplicação Django", "App Django", "Servidor", "Backend", "Site Django"]}, {"id": "pg", "label": "PostgreSQL", "aliases": ["Postgres", "Banco de dados", "Banco", "BD", "DB", "Banco PostgreSQL", "Postgresql"]}], "edges": [{"from": "nav", "to": "dj", "label": "envia requisição HTTP", "aliases": ["requisição HTTP", "requisição", "request", "HTTP request", "envia requisição", "faz requisição", "faz requisição HTTP", "requisita", "pede página", "pede a página", "GET", "envia GET", "HTTP", "requisicao", "envia request", "pede"]}, {"from": "dj", "to": "nav", "label": "devolve resposta HTTP", "aliases": ["resposta HTTP", "resposta", "response", "HTTP response", "devolve resposta", "envia resposta", "envia resposta HTTP", "responde", "devolve HTML", "envia HTML", "HTML", "devolve página", "envia página", "página", "retorna resposta", "retorna HTML", "retorna resposta HTTP", "retorna página"]}, {"from": "dj", "to": "pg", "label": "envia SQL", "aliases": ["SQL", "query", "consulta", "envia query", "envia consulta", "consulta SQL", "query SQL", "envia consulta SQL", "envia query SQL", "SELECT", "envia SELECT", "faz query", "faz consulta", "consulta dados", "pede dados", "busca dados", "consulta o banco"]}, {"from": "pg", "to": "dj", "label": "devolve linhas", "aliases": ["linhas", "dados", "devolve dados", "retorna dados", "retorna linhas", "resultado", "devolve resultado", "retorna resultado", "resultados", "envia dados", "envia linhas", "registros", "devolve registros", "retorna registros", "resposta", "responde", "devolve resposta"]}]});
export const browserAnswer: ConceptMap = {"nodes": [{"id": "n1", "shape": "rectangle", "x": 94.18359375, "y": 222.9453125, "w": 191.13671875, "h": 87.96875, "label": "Navegador (usuário)"}, {"id": "n2", "shape": "rectangle", "x": 492.04296875, "y": 218.41015625, "w": 202.65234375, "h": 90.40234375, "label": "App Django"}, {"id": "n3", "shape": "rectangle", "x": 912.46484375, "y": 215.9375, "w": 191.1640625, "h": 91.78515625, "label": "PostgreSQL"}], "edges": [{"from": "n1", "to": "n2", "label": "Solicita pagina de produtos"}, {"from": "n2", "to": "n3", "label": "Busca os produtos"}, {"from": "n3", "to": "n2", "label": "Retorna resultado"}, {"from": "n2", "to": "n1", "label": ""}], "annotations": [{"type": "text", "x": 378.02734375, "y": 339.50390625, "text": "Renderiza pagina com os produtos"}, {"type": "line", "from": [404.97265625, 338.55078125], "to": [266.75390625, 297.85546875], "arrow": true}]};

// A real manual test: labels written as loose text just above their arrows, and five Cliente→API arrows.
export const queueModel: ConceptMapPayload = {"nodes": [{"id": "cliente", "label": "Cliente", "aliases": ["Navegador", "Browser", "App", "Usuário"]}, {"id": "api", "label": "API", "aliases": ["Servidor web", "Backend"]}, {"id": "rabbit", "label": "RabbitMQ", "aliases": ["Fila", "Broker", "Rabbit", "Fila de mensagens", "MQ"]}, {"id": "worker", "label": "Worker", "aliases": ["Consumidor", "Consumer"]}, {"id": "banco", "label": "Banco", "aliases": ["Banco de dados", "DB", "Database", "BD", "Postgres"]}], "edges": [{"from": "cliente", "to": "api", "label": "envia POST e depois GET"}, {"from": "api", "to": "banco", "label": "grava job pendente"}, {"from": "api", "to": "rabbit", "label": "publica tarefa"}, {"from": "rabbit", "to": "worker", "label": "entrega mensagem"}, {"from": "worker", "to": "banco", "label": "grava resultado"}, {"from": "banco", "to": "api", "label": "devolve status e resultado"}, {"from": "api", "to": "cliente", "label": "responde 202 e depois o resultado"}]};
export const queueAnswer: ConceptMap = {"nodes": [{"id": "n1", "shape": "rectangle", "x": 47.8828125, "y": 230.3359375, "w": 193.26953125, "h": 92.75390625, "label": "Cliente"}, {"id": "n2", "shape": "rectangle", "x": 328.54296875, "y": 230.96484375, "w": 151.78515625, "h": 90.87109375, "label": "API"}, {"id": "n3", "shape": "rectangle", "x": 563.2734375, "y": 229.453125, "w": 165.36328125, "h": 93.046875, "label": "Worker"}, {"id": "n4", "shape": "rectangle", "x": 122.4140625, "y": 520.51953125, "w": 170.31640625, "h": 95.69921875, "label": "RabbitMQ"}, {"id": "n5", "shape": "rectangle", "x": 475.8359375, "y": 519.359375, "w": 192.23828125, "h": 86.7734375, "label": "Banco"}], "edges": [{"from": "n1", "to": "n2", "label": ""}, {"from": "n2", "to": "n4", "label": ""}, {"from": "n2", "to": "n5", "label": ""}, {"from": "n3", "to": "n4", "label": ""}, {"from": "n1", "to": "n2", "label": ""}, {"from": "n1", "to": "n2", "label": ""}, {"from": "n1", "to": "n2", "label": ""}, {"from": "n1", "to": "n2", "label": ""}, {"from": "n2", "to": "n1", "label": ""}, {"from": "n3", "to": "n5", "label": ""}], "annotations": [{"type": "text", "x": 279.0625, "y": 212.97265625, "text": "Solicita relatório e depois pergunta o status dele via report_id"}, {"type": "text", "x": 83.25, "y": 404.00390625, "text": "Manda msg para solicitar relatório"}, {"type": "text", "x": 544.10546875, "y": 371.47265625, "text": "Consome a msg que chega e inicia relatório"}, {"type": "text", "x": 619.93359375, "y": 482.66015625, "text": "Consulta os dados para gerar o relatório"}]};
