export function mountPhoneHand(target: HTMLElement): () => void {
  const hand = document.createElement('div')
  hand.className = 'ph-hand'
  hand.setAttribute('aria-hidden', 'true')
  hand.innerHTML = `
    <div class="ph-cuff ph-cuff-left"><span></span><i></i></div>
    <div class="ph-cuff ph-cuff-right"><span></span><i></i></div>
    <div class="ph-palm ph-palm-left"><i class="ph-knuckle ph-knuckle-1"></i><i class="ph-knuckle ph-knuckle-2"></i></div>
    <div class="ph-palm ph-palm-right"><i class="ph-knuckle ph-knuckle-1"></i><i class="ph-knuckle ph-knuckle-2"></i></div>
    <i class="ph-finger ph-finger-left-1"></i>
    <i class="ph-finger ph-finger-left-2"></i>
    <i class="ph-finger ph-finger-right-1"></i>
    <i class="ph-finger ph-finger-right-2"></i>
  `
  target.append(hand)
  return () => hand.remove()
}
