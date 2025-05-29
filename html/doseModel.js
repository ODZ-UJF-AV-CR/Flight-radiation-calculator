// Jednoduchý model pro odhad radiační dávky na základě délky letu a letové hladiny
// Výpočet je pouze orientační a nevychází z CARI-7 ani jiných certifikovaných modelů


/**
 * Odhad dávky v mikroSievertec (uSv) pro let s detailním profilem
 * @param {Array<{lat: number, lon: number, alt_ft: number, time_min: number}>} flightProfile - pole bodů s výškou ve stopách a časem v minutách od začátku letu
 * @returns {number} dávka v mikroSievertec (uSv)
 */
export async function estimateDoseDetailed(flightProfile,date) {
  try {

    // convert date to yyyy/mm/dd format
    let day= date.getDate().toString().padStart(2, '0');
    let month = (date.getMonth() + 1).toString().padStart(2, '0'); // měsíc je 0-indexovaný
    let year = date.getFullYear();
    let dateString = `${year}/${month}/${day}`;
 
    let body = {
      "date": dateString,
      "points": flightProfile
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
      return data.dose_value;
    }
  } catch (e) {
    console.error('API error:', e);
  }
  return 0;
}
