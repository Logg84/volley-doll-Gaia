// ============ Inquadratura adattiva (verticale / orizzontale) ============
// La camera di gioco era tarata sul 16:9 con campo visivo VERTICALE fisso (58°):
// in verticale il campo visivo orizzontale si restringeva e i lati del campo (e
// l'avatar) uscivano dall'inquadratura. Qui si mantiene la copertura orizzontale
// del 16:9 allargando il campo verticale (con un tetto) e, se non basta,
// allontanando e alzando la camera. Matematica pura, testabile senza GPU.

export const CAM_BASE = {
  fov: 58, // campo visivo verticale a 16:9
  refAspect: 16 / 9,
  backOffset: 7.0, // distanza della camera dalla linea di fondo
  height: 6.6, // quota minima della camera
  maxFov: 80, // oltre, la distorsione prospettica diventa fastidiosa e i giocatori rimpiccioliscono
  needHalfWidth: 3.4, // semi-larghezza da tenere visibile alla linea di fondo: in verticale la camera segue la giocatrice, quindi si privilegia la dimensione dei giocatori alla vista di tutto il campo
};

export interface CamFit {
  fov: number; // gradi, verticale
  dolly: number; // metri in più dietro la linea di fondo
  lift: number; // metri in più di quota
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function fitCamera(aspect: number): CamFit {
  const a = Number.isFinite(aspect) && aspect > 0.1 ? aspect : CAM_BASE.refAspect;
  if (a >= CAM_BASE.refAspect) return { fov: CAM_BASE.fov, dolly: 0, lift: 0 };
  // copertura orizzontale del 16:9 (tangente della semi-apertura)
  const tanH = Math.tan(rad(CAM_BASE.fov / 2)) * CAM_BASE.refAspect;
  const fov = Math.min(CAM_BASE.maxFov, Math.max(CAM_BASE.fov, deg(2 * Math.atan(tanH / a))));
  // se anche col tetto del FOV la linea di fondo è troppo stretta, allontana la camera
  const halfAtBase = Math.tan(rad(fov / 2)) * a * CAM_BASE.backOffset;
  const dolly =
    halfAtBase >= CAM_BASE.needHalfWidth
      ? 0
      : CAM_BASE.needHalfWidth / (Math.tan(rad(fov / 2)) * a) - CAM_BASE.backOffset;
  return { fov, dolly, lift: dolly * 0.4 };
}
