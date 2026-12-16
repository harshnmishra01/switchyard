'use strict';

const stations = {
  A:[65,200], B:[175,200], C:[285,200], D:[395,200], E:[505,200], F:[615,200], G:[725,200],
  H:[175,65], I:[285,65], J:[395,65], K:[505,65], L:[615,65],
  M:[175,335], N:[285,335], O:[395,335], P:[505,335], Q:[615,335]
};
const tracks = ['ABCDEFG','BHIJKLF','BMNOPQF','JDO'];
const scenarios = {
  'Central crossing': ['AG','JO','GA'],
  'Wait or collide': ['CE','JO'],
  'Rush hour': ['AG','JD','QH'],
  'Head-on pass': ['BG','FA'],
  'Six-train exchange': ['AG','GA','JO','HL','QM','BN'],
  'North loop': ['HL','LH','OJ']
};
if (typeof module !== 'undefined') module.exports = {stations, tracks, scenarios};
