export const isChecklistItemReady = item => item.estado === 'ok'
  || item.estado === 'na'
  || item.estado === 'falla' && Boolean(String(item.obs || '').trim())

export const countChecklistReady = items => items.filter(isChecklistItemReady).length
export const countChecklistFailuresNeedingDetails = items => items.filter(item => item.estado === 'falla' && !String(item.obs || '').trim()).length
