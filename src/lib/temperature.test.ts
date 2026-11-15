import { describe, expect, it } from 'vitest'
import { fahrenheitToCelsius as c, toCelsius } from './temperature'

describe('Fahrenheit → Celsius', () => {
  it('Ofentemperaturen gerundet wie in deutschen Rezepten', () => {
    expect([300, 325, 350, 375, 400, 425, 450].map(toCelsius)).toEqual([150, 160, 180, 190, 200, 220, 230])
  })
  it('englisch, explizit', () => {
    expect(c('Preheat oven to 350°F.')).toBe('Preheat oven to 180 °C.')
    expect(c('Bake at 400 degrees F for 20 minutes')).toBe('Bake at 200 °C for 20 minutes')
    expect(c('Heat to 375F')).toBe('Heat to 190 °C')
    expect(c('Bake at 350-375 °F')).toBe('Bake at 180–190 °C')
    expect(c('until it reaches 165°F inside')).toBe('until it reaches 74 °C inside')
  })
  it('ohne Einheit nur bei Ofenhitze', () => {
    expect(c('Preheat the oven to 425 degrees.')).toBe('Preheat the oven to 220 °C.')
    expect(c('Den Backofen auf 425 Grad vorheizen.')).toBe('Den Backofen auf 220 °C vorheizen.')
    expect(c('Um 90 Grad drehen')).toBe('Um 90 Grad drehen')
  })
  it('Celsius bleibt unverändert', () => {
    expect(c('Bei 180 °C backen')).toBe('Bei 180 °C backen')
    expect(c('Bei 250 Grad Celsius')).toBe('Bei 250 Grad Celsius')
    expect(c('auf 200°C')).toBe('auf 200°C')
  })
  it('deutsch übersetzt mit F', () => {
    expect(c('Ofen auf 350 Grad F vorheizen')).toBe('Ofen auf 180 °C vorheizen')
    expect(c('bei 400 Grad Fahrenheit')).toBe('bei 200 °C')
  })
})
