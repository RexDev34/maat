import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  formatBusinessHoursLines,
  extractFolioCandidate,
  formatServiceOrderReply,
  generateStructuredReply,
} from "../lib/chat/mobileReplyEngine.js";

const SAMPLE_BUSINESS = {
  name: "Maat Service",
  currency: "MXN",
  address: "Calle de la Grieta, Playas de Tijuana Secc Jardines del Sol",
  phone: "+52 6643984282",
  lat: 32.5149,
  lng: -117.0382,
  hours: {
    lun: { open: "09:00", close: "19:00", closed: false },
    mar: { open: "09:00", close: "19:00", closed: false },
    mie: { open: "09:00", close: "19:00", closed: false },
    jue: { open: "09:00", close: "19:00", closed: false },
    vie: { open: "09:00", close: "19:00", closed: false },
    sab: { open: "10:00", close: "15:00", closed: false },
    dom: { open: "", close: "", closed: true },
  },
};

const SAMPLE_PRODUCTS = [
  {
    id: "p1",
    name: "Pantalla Samsung S26 Ultra S948 OLED",
    category: "Pantallas",
    price: 2650,
    stock: 15,
    warrantyDays: 30,
    attributes: {
      calidad: "OLED",
      conMarco: true,
      color: "Blanco, Negro",
      compatibilidad: "S948U, S948F, S948U1, S948M",
      costoInterno: 900,
    },
  },
  {
    id: "p2",
    name: "Pantalla Samsung S26 Ultra S948 Incell",
    category: "Pantallas",
    price: 1380,
    stock: 12,
    warrantyDays: 30,
    attributes: {
      calidad: "Incell",
      color: "Negro",
    },
  },
  {
    id: "p3",
    name: "Samsung S24 Ultra S928",
    category: "Pantallas",
    price: 2010,
    stock: 15,
    attributes: { calidad: "OLED", conMarco: true, modeloCompatible: "S928" },
  },
  {
    id: "p4",
    name: "Samsung S25 Ultra S938",
    category: "Pantallas",
    price: 2030,
    stock: 15,
    attributes: { calidad: "OLED", conMarco: true, modeloCompatible: "S938" },
  },
  {
    id: "p5",
    name: "iPhone 15 Display Autoprogramable",
    category: "Pantallas",
    price: 1300,
    stock: 20,
    attributes: { calidad: "Incell", conMarco: true, modeloCompatible: "iPhone 15" },
  },
  {
    id: "p6",
    name: "Batería iPhone 17 Pro Max",
    category: "Baterías",
    price: 950,
    stock: 0,
    attributes: { calidad: "Original" },
  },
];

const SAMPLE_SERVICES = [
  {
    id: "s1",
    name: "Instalación de Pantalla",
    description: "La garantía varía dependiendo si proporcionamos la pieza nosotros o tú la traes a instalación.",
    price: 250,
    priceMax: 600,
    priceType: "range",
    duration: "60 a 90 min",
    isPublic: true,
    isActive: true,
  },
];

test("formats structured hours in 12h format for both Spanish and English keys without raw JSON", () => {
  const esLines = formatBusinessHoursLines(SAMPLE_BUSINESS.hours);
  assert.equal(esLines[0], "Lunes: 9:00 a.m. a 7:00 p.m.");
  assert.equal(esLines[5], "Sábado: 10:00 a.m. a 3:00 p.m.");
  assert.equal(esLines[6], "Domingo: Cerrado");

  const enLines = formatBusinessHoursLines({
    mon: { open: "10:00", close: "19:30", closed: false },
    sun: { open: "", close: "", closed: true },
  });
  assert.equal(enLines[0], "Lunes: 10:00 a.m. a 7:30 p.m.");
  assert.equal(enLines[6], "Domingo: Cerrado");
});

test("hours and address query formats schedule cleanly, attaches location metadata, and omits unrequested phone", () => {
  const res = generateStructuredReply({
    business: SAMPLE_BUSINESS,
    userQuery: "hola buenas tardes cual es su horario y direccion?",
    customerName: "Victor Cabrera",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
  });

  assert.match(res.replyText, /Victor/);
  assert.match(res.replyText, /Lunes: 9:00 a\.m\. a 7:00 p\.m\./);
  assert.match(res.replyText, /Domingo: Cerrado/);
  assert.match(res.replyText, /Calle de la Grieta/);
  assert.doesNotMatch(res.replyText, /\{"lun"/);
  assert.doesNotMatch(res.replyText, /Teléfono:/);
  assert.equal(res.metadata?.location?.lat, 32.5149);
  assert.equal(res.metadata?.location?.lng, -117.0382);
  assert.match(res.metadata?.location?.mapsUrl || "", /google\.com\/maps/);
});

test("location metadata falls back to address search URL when business has no coordinates", () => {
  const res = generateStructuredReply({
    business: { ...SAMPLE_BUSINESS, lat: null, lng: null },
    userQuery: "donde estan ubicados?",
    customerName: "Victor",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
  });

  assert.equal(res.metadata?.location?.lat, null);
  assert.equal(res.metadata?.location?.lng, null);
  assert.match(res.metadata?.location?.mapsUrl || "", /Calle%20de%20la%20Grieta/);
});

test("specific product query returns ONLY matching model, dynamic attributes, warranty action, and NO stock counts or services", () => {
  const res = generateStructuredReply({
    business: SAMPLE_BUSINESS,
    userQuery: "tienes pantalla para s26 ultra y que precio tiene?",
    customerName: "Victor",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
  });

  assert.match(res.replyText, /Victor/);
  assert.match(res.replyText, /S26 Ultra S948 OLED/);
  assert.match(res.replyText, /S26 Ultra S948 Incell/);
  assert.match(res.replyText, /\$2,650 MXN/);
  assert.match(res.replyText, /\$1,380 MXN/);
  assert.match(res.replyText, /Color:/);
  assert.match(res.replyText, /- Blanco/);
  assert.match(res.replyText, /Compatibilidad:/);
  assert.match(res.replyText, /- S948U/);
  assert.match(res.replyText, /30 días de garantía/);
  assert.match(res.replyText, /servicio de instalación/i);

  // Must NOT include unrelated models, stock counts, internal costs, or service prices
  assert.doesNotMatch(res.replyText, /S24 Ultra/);
  assert.doesNotMatch(res.replyText, /S25 Ultra/);
  assert.doesNotMatch(res.replyText, /iPhone 15/);
  assert.doesNotMatch(res.replyText, /15 disponibles/);
  assert.doesNotMatch(res.replyText, /900/);
  assert.doesNotMatch(res.replyText, /\$250/);

  assert.ok(res.metadata?.actions?.some((a) => a.type === "warranty_policies"));
});

test("out-of-stock product responds with exact polite message and no stock count", () => {
  const res = generateStructuredReply({
    business: SAMPLE_BUSINESS,
    userQuery: "tienen bateria para iphone 17 pro max?",
    customerName: "Victor",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
  });

  assert.match(res.replyText, /Lo sentimos, Victor/);
  assert.match(res.replyText, /Batería iPhone 17 Pro Max/);
  assert.match(res.replyText, /un par de días/);
  assert.match(res.replyText, /¿Hay algo más con lo que pueda ayudarte\?/);
});

test("service installation inquiry queries only active services and includes request_human button for range pricing", () => {
  const res = generateStructuredReply({
    business: SAMPLE_BUSINESS,
    userQuery: "ok me interesa la oled, cuanto cobran por instalarla y cuanto tardan?",
    customerName: "Victor",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
  });

  assert.match(res.replyText, /\$250 MXN hasta \$600 MXN/);
  assert.match(res.replyText, /60 a 90 min/);
  assert.doesNotMatch(res.replyText, /S24 Ultra/);
  assert.doesNotMatch(res.replyText, /\$2,650/);
  assert.ok(res.metadata?.actions?.some((a) => a.type === "request_human"));
});

test("folio extraction and all 4 service order states format accurately", () => {
  assert.equal(extractFolioCandidate("mi folio es OS-000142"), "OS-000142");
  assert.equal(extractFolioCandidate("folio 142"), "OS-000142");
  assert.equal(extractFolioCandidate("tienes pantalla para s26 ultra"), null);

  const ready = formatServiceOrderReply({
    customerName: "Victor",
    businessName: "Maat Service",
    requestedFolio: "OS-000142",
    order: {
      folio: "OS-000142",
      status: "LISTO",
      serviceName: "Cambio de Display iPhone 15 OLED",
      assetName: "iPhone 15",
    },
  });
  assert.match(ready.replyText, /OS-000142/);
  assert.match(ready.replyText, /Terminado, ya puedes pasar por tu iPhone 15/);

  const inProgress = formatServiceOrderReply({
    customerName: "Victor",
    businessName: "Maat Service",
    requestedFolio: "OS-000142",
    order: {
      folio: "OS-000142",
      status: "EN_REPARACION",
      serviceName: "Cambio de Display iPhone 15 OLED",
      assetName: "iPhone 15",
    },
  });
  assert.match(inProgress.replyText, /trabajando duro para brindarte el mejor servicio de calidad/);

  const cancelled = formatServiceOrderReply({
    customerName: "Victor",
    businessName: "Maat Service",
    requestedFolio: "OS-000142",
    order: {
      folio: "OS-000142",
      status: "CANCELADO",
      serviceName: "Cambio de Display iPhone 15 OLED",
      cancellationReason: "El cliente decidió no proceder con el presupuesto.",
    },
  });
  assert.match(cancelled.replyText, /cancelado/i);
  assert.match(cancelled.replyText, /Motivo: El cliente decidió no proceder/);
  assert.ok(cancelled.metadata?.actions?.some((a) => a.type === "request_human"));

  const notFound = formatServiceOrderReply({
    customerName: "Victor",
    businessName: "Maat Service",
    requestedFolio: "OS-000999",
    order: null,
  });
  assert.match(notFound.replyText, /OS-000999 no existe o tu garantía ha caducado/);
  assert.ok(notFound.metadata?.actions?.some((a) => a.type === "request_human"));
});

test("open question outside catalog responds helpfully and offers request_human action", () => {
  const res = generateStructuredReply({
    business: SAMPLE_BUSINESS,
    userQuery: "aceptan pagos a meses sin intereses con tarjeta de credito?",
    customerName: "Victor",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
  });

  assert.match(res.replyText, /Victor/);
  assert.ok(res.metadata?.actions?.some((a) => a.type === "request_human"));
});

const gen = (userQuery, extra = {}) =>
  generateStructuredReply({
    business: SAMPLE_BUSINESS,
    userQuery,
    customerName: "Victor",
    products: SAMPLE_PRODUCTS,
    services: SAMPLE_SERVICES,
    ...extra,
  });

test("facts: horario devuelve intent business_info y hoursLines", () => {
  const r = gen("a qué hora abren");
  assert.equal(r.intent, "business_info");
  assert.equal(r.facts.intent, "business_info");
  assert.equal(r.facts.hoursLines.length, 7);
  assert.equal(r.facts.customerFirstName, "Victor");
  assert.equal(r.facts.currency, "MXN");
});

test("facts: producto encontrado incluye nombre y precio", () => {
  const r = gen("tienes pantalla para s26 ultra y que precio tiene?");
  assert.equal(r.intent, "products");
  const fixture = SAMPLE_PRODUCTS.find((p) => p.name === r.facts.products[0].name);
  assert.ok(fixture);
  assert.equal(r.facts.products[0].price, fixture.price);
  assert.equal(r.facts.products[0].inStock, true);
  assert.ok(r.facts.requestedSubject);
});

test("facts: producto sin existencia marca inStock false", () => {
  const r = gen("tienen bateria para iphone 17 pro max?");
  assert.equal(r.intent, "products");
  assert.equal(r.facts.products[0].inStock, false);
});

test("facts: insulto devuelve intent abuse sin productos", () => {
  const r = gen("eres un idiota");
  assert.equal(r.intent, "abuse");
  assert.equal(r.facts.products, undefined);
});

test("facts: servicio devuelve intent services con precio y rango", () => {
  const r = gen("ok me interesa la oled, cuanto cobran por instalarla y cuanto tardan?");
  assert.equal(r.intent, "services");
  assert.equal(r.facts.services[0].price, 250);
  assert.equal(r.facts.services[0].priceMax, 600);
});

test("facts: saludo, gracias, despedida y fallback", () => {
  assert.equal(gen("hola").intent, "greeting");
  assert.equal(gen("muchas gracias").intent, "thanks");
  assert.equal(gen("adios").intent, "goodbye");
  assert.equal(gen("aceptan pagos a meses sin intereses con tarjeta de credito?").intent, "open");
  assert.equal(gen("quiero saber el estado de mi servicio").intent, "folio_prompt");
});

test("facts: folio devuelve order con folio y status", () => {
  const found = formatServiceOrderReply({
    customerName: "Victor",
    businessName: "Maat Service",
    requestedFolio: "OS-000142",
    order: { folio: "OS-000142", status: "LISTO", serviceName: "Cambio de Display", assetName: "iPhone 15" },
  });
  assert.equal(found.intent, "folio");
  assert.equal(found.facts.order.folio, "OS-000142");
  assert.equal(found.facts.order.status, "LISTO");
  const missing = formatServiceOrderReply({
    customerName: "Victor",
    businessName: "Maat Service",
    requestedFolio: "OS-000999",
    order: null,
  });
  assert.equal(missing.intent, "folio");
  assert.equal(missing.facts.order, null);
});

test("paridad: replyText no cambia", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/reply-parity.json", import.meta.url), "utf8"));
  assert.equal(fx.cases.length, 6);
  for (const c of fx.cases) {
    const r = generateStructuredReply({
      business: SAMPLE_BUSINESS,
      userQuery: c.query,
      customerName: fx.customerName,
      products: SAMPLE_PRODUCTS,
      services: SAMPLE_SERVICES,
    });
    assert.equal(r.replyText, c.replyText, c.query);
  }
});
