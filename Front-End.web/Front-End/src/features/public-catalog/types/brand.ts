export interface PublicBrand {
  idMarca: number
  nombre: string
  urlImagen: string | null
  // Hasta 3 nombres cortos de productos de la marca, de ejemplo en la tarjeta.
  productos?: string[]
}
