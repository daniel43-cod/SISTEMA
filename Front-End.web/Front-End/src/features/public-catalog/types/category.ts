export interface PublicCategory {
  idCategoria: number
  nombre: string
  urlImagen: string | null
  /** Nombres de las marcas activas de la categoría (vacío si el servidor no los envía). */
  marcas: string[]
}
