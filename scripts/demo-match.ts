import { coaches } from "../shared/data/coaches";
import { formationOrDefault } from "../shared/formations";
import { legends } from "../shared/legends";
import { searchPeople } from "../shared/search";
import type { Coach, Legend } from "../shared/types";
import { RoomStore } from "../server/store";

function person<T extends Legend | Coach>(query: string, pool: T[], expect: string): T {
  const hit = searchPeople(query, pool, 1)[0];
  if (!hit || !hit.name.toLowerCase().includes(expect.toLowerCase())) {
    throw new Error(`Busca "${query}" achou ${hit?.name ?? "ninguém"}, esperava ${expect}.`);
  }
  return hit;
}

const L = (query: string, expect: string) => person(query, legends, expect).id;
const C = (query: string, expect: string) => person(query, coaches, expect).id;

export function demoQueues() {
  const nando: { id: string; slot: number | "coach" }[] = [
    { id: L("CR7", "Cristiano"), slot: slot("4123", "LW") },
    { id: L("Gaucho", "Ronaldinho"), slot: slot("4123", "CAM") },
    { id: L("Kaka", "Kaká"), slot: slot("4123", "CAM", 1) },
    { id: L("Casemiro", "Casemiro"), slot: slot("4123", "CDM") },
    { id: L("Roberto Carlos", "Roberto Carlos"), slot: slot("4123", "LB") },
    { id: L("Lucio", "Lúcio"), slot: slot("4123", "CB") },
    { id: L("Pepe", "Pepe"), slot: slot("4123", "CB", 1) },
    { id: L("Hakimi", "Hakimi"), slot: slot("4123", "RB") },
    { id: L("Rodrygo", "Rodrygo"), slot: slot("4123", "RW") },
    { id: L("Harry Kane", "Kane"), slot: slot("4123", "ST") },
    { id: L("Ceni", "Ceni"), slot: slot("4123", "GK") },
    { id: C("Luis Enrique", "Enrique"), slot: "coach" },
  ];
  const bia: { id: string; slot: number | "coach" }[] = [
    { id: L("Pele", "Pelé"), slot: slot("433", "ST") },
    { id: L("Messi", "Messi"), slot: slot("433", "RW") },
    { id: L("Garrincha", "Garrincha"), slot: slot("433", "LW") },
    { id: L("Zidane", "Zidane"), slot: slot("433", "CM") },
    { id: L("Xavi", "Xavi"), slot: slot("433", "CM", 1) },
    { id: L("Iniesta", "Iniesta"), slot: slot("433", "CM", 2) },
    { id: L("Cafu", "Cafu"), slot: slot("433", "RB") },
    { id: L("Baresi", "Baresi"), slot: slot("433", "CB") },
    { id: L("Maldini", "Maldini"), slot: slot("433", "CB", 1) },
    { id: L("Nilton Santos", "Nilton"), slot: slot("433", "LB") },
    { id: L("Noer", "Neuer"), slot: slot("433", "GK") },
    { id: C("Guardiola", "Guardiola"), slot: "coach" },
  ];
  const caio: { id: string; slot: number | "coach" }[] = [
    { id: L("Maradona", "Maradona"), slot: slot("4231", "CAM") },
    { id: L("Fenomeno", "Ronaldo"), slot: slot("4231", "ST") },
    { id: L("Croyff", "Cruyff"), slot: slot("4231", "LW") },
    { id: L("Beckenbauer", "Beckenbauer"), slot: slot("4231", "CB") },
    { id: L("Buffon", "Buffon"), slot: slot("4231", "GK") },
    { id: L("Rijkaard", "Rijkaard"), slot: slot("4231", "CDM") },
    { id: L("Matthaus", "Matthäus"), slot: slot("4231", "CDM", 1) },
    { id: L("Best", "Best"), slot: slot("4231", "RW") },
    { id: L("Nesta", "Nesta"), slot: slot("4231", "CB", 1) },
    { id: L("Facchetti", "Facchetti"), slot: slot("4231", "LB") },
    { id: L("Carlos Alberto", "Carlos Alberto"), slot: slot("4231", "RB") },
    { id: C("Sacchi", "Sacchi"), slot: "coach" },
  ];
  return { nando, bia, caio };
}

/** Três elencos de resenha, no modo livre, do jeito que o grupo faria no chat. */
export function playDemo() {
  const store = new RoomStore(() => 1_700_000_000_000);
  const ids = { nando: "player-nando", bia: "player-biaaa", caio: "player-caio1" };
  const created = store.create(ids.nando, "Nando");
  store.join(created.code, ids.bia, "Bia");
  store.join(created.code, ids.caio, "Caio");
  store.updateSettings(created.code, ids.nando, { mode: "free", pickSeconds: 0, freeMinutes: 0 });
  store.start(created.code, ids.nando);

  const code = created.code;
  store.setFormation(code, ids.nando, "4123", false);
  store.setFormation(code, ids.bia, "433", false);
  store.setFormation(code, ids.caio, "4231", false);

  const queues = demoQueues();
  for (const pick of queues.nando) store.pick(code, ids.nando, pick.id, pick.slot);
  for (const pick of queues.bia) store.pick(code, ids.bia, pick.id, pick.slot);
  for (const pick of queues.caio) store.pick(code, ids.caio, pick.id, pick.slot);
  store.lock(code, ids.nando);
  store.lock(code, ids.bia);
  store.lock(code, ids.caio);
  return store.present(code, ids.nando, false);
}

function slot(formationId: string, pos: string, nth = 0) {
  let seen = 0;
  const formation = formationOrDefault(formationId);
  for (let index = 0; index < formation.slots.length; index++) {
    if (formation.slots[index].pos === pos) {
      if (seen === nth) return index;
      seen += 1;
    }
  }
  throw new Error(`Sem vaga ${pos} em ${formationId}`);
}

