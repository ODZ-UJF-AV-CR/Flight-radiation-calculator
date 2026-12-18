// Jednoduchý model pro odhad radiační dávky na základě délky letu a letové hladiny
// Výpočet je pouze orientační a nevychází z CARI-7 ani jiných certifikovaných modelů


/**
 * Odhad dávky v mikroSievertec (uSv) pro let s detailním profilem
 * @param {Array<{lat: number, lon: number, alt_ft: number, time_min: number}>} flightProfile - pole bodů s výškou ve stopách a časem v minutách od začátku letu
 * @param {string} model - "cari7" (binárka CARI-7) nebo "pycari" (Python přepis CARI-7A)
 * @returns {{dose: number, series: object|null}} dávka v µSv a průběh příkonu (jen pycari)
 */
export async function estimateDoseDetailed(flightProfile, date, model = 'cari7') {
  try {

    // convert date to yyyy/mm/dd format
    let day= date.getDate().toString().padStart(2, '0');
    let month = (date.getMonth() + 1).toString().padStart(2, '0'); // měsíc je 0-indexovaný
    let year = date.getFullYear();
    let dateString = `${year}/${month}/${day}`;
 
    let body = {
      "date": dateString,
      "points": flightProfile,
      "model": model
    }

    const response = await fetch('/flightprofile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    console.log('API response:', data);
    // Pokud odpověď obsahuje dávku, vrať ji
    if (data && data.status === 'success' && typeof data.dose_value === 'number') {
      return { dose: data.dose_value, series: data.series || null };
    }
  } catch (e) {
    console.error('API error:', e);
  }
  return { dose: 0, series: null };
}
