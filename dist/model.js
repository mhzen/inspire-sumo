const Bracket = (() => {
  const rounds = ['64 Besar', '32 Besar', '16 Besar', 'Perempat final', 'Semifinal', 'Final'];
  let seeds = [1];
  for (let size = 2; size <= 64; size *= 2) {
    seeds = seeds.flatMap(seed => [seed, size + 1 - seed]);
  }

  const defaultName = seed => 'Team ' + seed;
  const draw = [
    ['IRC_TWILIGHT', 'RVA WHITE DRAGON', 'NIAMUDIN'],
    ['JAGANG HII HUU', 'AMBABOT', 'IRC_VOIDWARE'],
    ['GODZILLA', 'IRC_LOKAJAYA', 'RVA SHINOBILURK'],
    ['DWIWARNA BOT', 'FOR U', 'MEGALODON'],
    ['MAN 2 MADIUN', 'RE SUMO', 'MR-GAN ROBOTIC'],
    ['TSANDIESTA', 'SESHA', 'TESLA'],
    ['M-ARC (MIN 3 NGAWI)', 'IIS Magetan', 'AMBATECH'],
    ['AEGIS ROBOTICS', 'MUCHIL', 'KADABOT SUMO'],
    ['A MIMIR', 'IRC_DHISANCARA', 'DOA IBU'],
    ['RVA TAKUMI', 'HIHU', 'MUCHIL 2'],
    ['AMBATUNNER', 'T-REX JUNIOR', 'DIVERENT'],
    ['T-REX', 'RVA PATHER JAGUAR', 'IRC_TUBIRU'],
    ['HARAPAN ORTU', 'IRC_RONGGOLAWE', 'RVA BUMBLEBEE'],
    ['RVA THE 13 PRIME', 'TIM KOREK MANIA', 'RAPTOR'],
    ['IRC_EL CHUS PEW PEW', 'RVA NIGHT FORCE', 'BAROKAH ABAH MAHPUD'],
    ['IRC_HHFNS', null, 'RVA BLACKBULL']
  ];
  const roster = [];
  draw.flatMap(([first, second, direct]) => [first, second, direct, null])
    .forEach((name, index) => { roster[seeds[index] - 1] = name; });

  const codes = [
    [...Array.from({ length: 15 }, (_, i) => i < 8 ? i + 1 : i + 21)],
    [9, 10, 11, 12, 13, 14, 15, 16, 36, 37, 38, 39, 40, 41, 42, 43],
    [17, 18, 19, 20, 44, 45, 46, 47],
    [21, 22, 23, 24], [25, 26], [28]
  ];
  const defaults = () => ({
    version: 1,
    names: Array.from({ length: 64 }, (_, i) => defaultName(i + 1)),
    winners: {},
    zoom: 100
  });

  const openingSlots = pdfDraw => seeds.map(seed => !pdfDraw || roster[seed - 1] ? seed : null);

  const slotKey = (matchId, side) => matchId + ':' + side;

  function applySlots(matchId, teams, occupied, assignments, placed) {
    for (const [side, team] of teams.entries()) {
      const key = slotKey(matchId, side);
      if (Object.hasOwn(assignments, key)) {
        teams[side] = assignments[key];
        occupied[side] = Boolean(teams[side]);
      } else if (team && placed.has(team)) {
        teams[side] = null;
        occupied[side] = false;
      } else if (team) placed.add(team);
    }
  }

  function matches(winners, pdfDraw = false, slots = openingSlots(pdfDraw), assignments = {}) {
    const result = [];
    for (let round = 0; round < rounds.length; round++) {
      const column = [];
      const placed = new Set(Object.entries(assignments)
        .filter(([key, team]) => team && key.startsWith(round + '-')).map(([, team]) => team));
      for (let index = 0; index < (32 >> round); index++) {
        const id = round + '-' + index;
        const previous = result[round - 1];
        const feeders = previous?.slice(index * 2, index * 2 + 2);
        const teams = feeders ? feeders.map(match => match.winner) : slots.slice(index * 2, index * 2 + 2);
        const occupied = feeders ? feeders.map(match => !match.empty) : teams.map(Boolean);
        applySlots(id, teams, occupied, assignments, placed);
        if (teams[0] && teams[0] === teams[1]) {
          teams[1] = null;
          occupied[1] = false;
        }
        const empty = occupied.every(value => !value);
        const bye = !empty && occupied.includes(false);
        const winner = bye ? teams[occupied.indexOf(true)] : teams.every(Boolean) && teams.includes(winners[id]) ? winners[id] : null;
        const code = pdfDraw ? codes[round][round === 0 ? index / 2 : index] ?? null : null;
        column.push({ id, round, index, teams, winner, bye, empty, code });
      }
      result.push(column);
    }
    return result;
  }

  function normalize(saved) {
    const state = defaults();
    if (saved?.version !== 1) return state;
    if (saved.pdfDraw === true) state.pdfDraw = true;
    state.names = state.names.map((name, i) =>
      (typeof saved.names?.[i] === 'string' && saved.names[i].trim().slice(0, 80)) || name);
    for (const match of matches(saved.winners ?? {}, state.pdfDraw).flat()) {
      if (match.winner && !match.bye) state.winners[match.id] = match.winner;
    }
    if ([25, 50, 75, 100, 125, 150].includes(saved.zoom)) state.zoom = saved.zoom;
    return state;
  }

  function changeWinner(winners, match, seed) {
    const next = { ...winners, [match.id]: seed };
    let cleared = 0;
    for (let round = match.round + 1, index = match.index; round < rounds.length; round++) {
      index = Math.floor(index / 2);
      const id = round + '-' + index;
      if (!next[id]) break;
      delete next[id];
      cleared++;
    }
    return { next, cleared };
  }

  function allMatches(snapshot) {
    const assignments = snapshot.assignments ?? {};
    const columns = matches(snapshot.winners, snapshot.pdfDraw, snapshot.slots, assignments);
    const teams = columns[4].map(match => match.winner && (match.teams.find(seed => seed && seed !== match.winner) ?? null));
    const occupied = columns[4].map(match => !match.empty && !match.bye);
    const placed = new Set(Object.entries(assignments)
      .filter(([key, team]) => team && key.startsWith('third:')).map(([, team]) => team));
    applySlots('third', teams, occupied, assignments, placed);
    if (teams[0] && teams[0] === teams[1]) {
      teams[1] = null;
      occupied[1] = false;
    }
    const empty = occupied.every(value => !value);
    const bye = !empty && occupied.includes(false);
    return [...columns.flat(), { id: 'third', round: 5, index: 0, teams, code: snapshot.pdfDraw ? 27 : null,
      empty, bye, winner: teams.every(Boolean) && teams.includes(snapshot.winners.third) ? snapshot.winners.third : null }];
  }

  const arena = (match, pdfDraw = false) => match?.code >= 29 ||
    (pdfDraw && match?.round === 0 && match.index >= 16) ? 2 : 1;
  const arenaMatches = state => allMatches(state).filter(match =>
    !state.arena || (match.code && arena(match, state.pdfDraw) === state.arena));

  function handoffFeeders(match) {
    if (match.code !== 23 && match.code !== 24) return [];
    const round = match.round - 1;
    const branchSize = 2 ** (round + 1);
    const slots = openingSlots(true);
    return [match.index * 2, match.index * 2 + 1].map(index => ({
      code: codes[round][index],
      teams: slots.slice(index * branchSize, (index + 1) * branchSize).filter(Boolean)
    }));
  }

  const codeFor = (match, pdfDraw) => match.code ? 'M' + match.code :
    pdfDraw && match.round === 0 ? 'P' + String(match.index + 1).padStart(2, '0') : match.id;

  return { rounds, defaults, defaultName, matches, normalize, changeWinner, roster, allMatches, arena,
    openingSlots, codeFor, slotKey, arenaMatches, handoffFeeders };
})();

if (typeof module !== 'undefined') module.exports = Bracket;
