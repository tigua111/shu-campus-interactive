export function mountPhoneHand(target: HTMLElement): () => void {
  const hand = document.createElement('div')
  hand.className = 'ph-hand'
  hand.setAttribute('aria-hidden', 'true')
  hand.innerHTML = `
    <div class="ph-cuff ph-cuff-right"></div>
    <div class="ph-palm ph-palm-right"></div>
    <i class="ph-thumb"></i>
  `
  target.append(hand)
  return () => hand.remove()
}
