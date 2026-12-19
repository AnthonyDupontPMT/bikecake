// Fabrique une « montée locale » GPX réaliste : approche, col de 4 km en lacets, descente, bruit GPS.
function makeGpx({ name = 'Ma montée du dimanche', noise = 1.5, seed = 7 } = {}) {
  let a = seed;
  const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647) - 0.5;
  const lat0 = 45.5, lon0 = -73.6;
  const pts = [];
  let x = 0, z = 0, ele = 60, heading = 0.3;
  for (let d = 0; d <= 9000; d += 10) {
    let grade = 0.01;
    if (d > 1500 && d <= 5500) grade = 0.065 + 0.015 * Math.sin(d / 300);
    if (d > 5500 && d <= 8000) grade = -0.09;
    if (d > 8000) grade = 0;
    ele += grade * 10;
    // Lacets pendant le col
    heading += d > 1500 && d <= 5500 ? 0.018 * Math.sign(Math.sin(d / 400)) : 0.002;
    x += Math.cos(heading) * 10;
    z += Math.sin(heading) * 10;
    const lat = lat0 + z / 111_195;
    const lon = lon0 + x / (111_195 * Math.cos((lat0 * Math.PI) / 180));
    pts.push(`<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"><ele>${(ele + rnd() * noise * 2).toFixed(1)}</ele></trkpt>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>${name}</name><trkseg>
${pts.join('\n')}
  </trkseg></trk>
</gpx>`;
}
module.exports = { makeGpx };
