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

  function matches(winners, pdfDraw = false) {
    const result = [];
    for (let round = 0; round < rounds.length; round++) {
      const column = [];
      for (let index = 0; index < (32 >> round); index++) {
        const id = round + '-' + index;
        const previous = result[round - 1];
        const teams = previous
          ? [previous[index * 2].winner, previous[index * 2 + 1].winner]
          : seeds.slice(index * 2, index * 2 + 2).map(seed => !pdfDraw || roster[seed - 1] ? seed : null);
        const bye = pdfDraw && round === 0 && teams.includes(null);
        const winner = bye ? teams.find(Boolean) : teams.every(Boolean) && teams.includes(winners[id]) ? winners[id] : null;
        const code = pdfDraw && !bye ? codes[round][round === 0 ? index / 2 : index] : null;
        column.push({ id, round, index, teams, winner, bye, code });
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

  return { rounds, defaults, defaultName, matches, normalize, changeWinner, roster };
})();

if (typeof module !== 'undefined') module.exports = Bracket;
