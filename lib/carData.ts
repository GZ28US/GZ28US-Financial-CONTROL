export const years = [
  1968, 1969, 1970,
  1992, 1993, 1994, 1995, 1996,
  2005, 2006, 2007, 2008,
  2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017,
  2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027,
]

export const manufacturersByYear: Record<number, string[]> = {
  1968: ['MOPAR'], 1969: ['MOPAR'], 1970: ['MOPAR'],
  1992: ['MOPAR', 'GM'], 1993: ['MOPAR', 'GM'], 1994: ['MOPAR', 'GM'], 1995: ['MOPAR', 'GM'], 1996: ['GM'],
  2005: ['GM'], 2006: ['MOPAR', 'GM'], 2007: ['MOPAR', 'GM'], 2008: ['MOPAR', 'GM'],
  2009: ['MOPAR', 'GM'],
  2010: ['MOPAR', 'GM'], 2011: ['MOPAR', 'GM'], 2012: ['MOPAR', 'GM'], 2013: ['MOPAR', 'GM'],
  2014: ['MOPAR', 'GM'],
  2015: ['MOPAR', 'GM', 'FORD'],
  2016: ['MOPAR', 'GM', 'FORD'],
  2017: ['MOPAR', 'GM', 'FORD'],
  2018: ['MOPAR', 'GM', 'FORD'],
  2019: ['MOPAR', 'GM', 'FORD'],
  2020: ['MOPAR', 'GM', 'FORD'],
  2021: ['MOPAR', 'GM', 'FORD'],
  2022: ['MOPAR', 'GM', 'FORD'],
  2023: ['MOPAR', 'GM', 'FORD'],
  2024: ['MOPAR', 'GM', 'FORD'],
  2025: ['MOPAR', 'GM', 'FORD'],
  2026: ['MOPAR', 'GM', 'FORD'],
  2027: ['MOPAR'],
}

export const brandsByManufacturerAndYear: Record<string, Record<number, string[]>> = {
  MOPAR: {
    1968: ['DODGE'], 1969: ['DODGE'], 1970: ['DODGE'],
    1992: ['DODGE'], 1993: ['DODGE'], 1994: ['DODGE'], 1995: ['DODGE'],
    2006: ['DODGE'], 2007: ['DODGE'], 2008: ['DODGE'],
    2009: ['DODGE', 'RAM'],
    2010: ['DODGE'], 2011: ['DODGE'], 2012: ['DODGE'], 2013: ['DODGE'], 2014: ['DODGE'],
    2015: ['DODGE', 'RAM'], 2016: ['DODGE', 'RAM'], 2017: ['DODGE', 'RAM'], 2018: ['DODGE', 'RAM'],
    2019: ['DODGE'], 2020: ['DODGE'],
    // RAM back 2021-2024: the 1500 TRX years.
    2021: ['DODGE', 'RAM'], 2022: ['DODGE', 'RAM'], 2023: ['DODGE', 'RAM'],
    2024: ['DODGE', 'RAM'], 2025: ['DODGE'], 2026: ['DODGE'],
    // 2027: a volta do TRX — RAM de novo na lista.
    2027: ['RAM'],
  },
  GM: {
    1992: ['CHEVROLET'], 1993: ['CHEVROLET'], 1994: ['CHEVROLET'], 1995: ['CHEVROLET'], 1996: ['CHEVROLET'],
    2005: ['CHEVROLET'], 2006: ['CHEVROLET'], 2007: ['CHEVROLET'], 2008: ['CHEVROLET'], 2009: ['CHEVROLET'],
    2010: ['CHEVROLET'], 2011: ['CHEVROLET'], 2012: ['CHEVROLET'], 2013: ['CHEVROLET'],
    2014: ['CHEVROLET'], 2015: ['CHEVROLET'], 2016: ['CHEVROLET'], 2017: ['CHEVROLET'],
    2018: ['CHEVROLET'], 2019: ['CHEVROLET'], 2020: ['CHEVROLET'], 2021: ['CHEVROLET'],
    2022: ['CHEVROLET'], 2023: ['CHEVROLET'], 2024: ['CHEVROLET'], 2025: ['CHEVROLET'], 2026: ['CHEVROLET'],
  },
  FORD: {
    2015: ['FORD'], 2016: ['FORD'],
    2017: ['FORD'], 2018: ['FORD'], 2019: ['FORD'], 2020: ['FORD'],
    2021: ['FORD'], 2022: ['FORD'], 2023: ['FORD'], 2024: ['FORD'],
    2025: ['FORD'], 2026: ['FORD'],
  },
}

export const modelsByBrandAndYear: Record<string, Record<number, string[]>> = {
  DODGE: {
    1968: ['CHARGER'], 1969: ['CHARGER'], 1970: ['CHARGER'],
    1992: ['VIPER'], 1993: ['VIPER'], 1994: ['VIPER'], 1995: ['VIPER'],
    2006: ['CHARGER'], 2007: ['CHARGER'],
    2008: ['CHALLENGER', 'CHARGER'], 2009: ['CHALLENGER', 'CHARGER'], 2010: ['CHALLENGER', 'CHARGER'],
    2011: ['CHALLENGER', 'CHARGER'], 2012: ['CHALLENGER', 'CHARGER'], 2013: ['CHALLENGER', 'CHARGER', 'VIPER'],
    2014: ['CHALLENGER', 'CHARGER', 'VIPER'], 2015: ['CHALLENGER', 'CHARGER', 'VIPER'], 2016: ['CHALLENGER', 'CHARGER', 'VIPER'],
    2017: ['CHALLENGER', 'CHARGER', 'VIPER'],
    2018: ['CHALLENGER', 'CHARGER'],
    2019: ['CHALLENGER', 'CHARGER'],
    2020: ['CHALLENGER', 'CHARGER'],
    2021: ['CHALLENGER', 'CHARGER', 'DURANGO'],
    2022: ['CHALLENGER', 'CHARGER'],
    2023: ['CHALLENGER', 'CHARGER', 'DURANGO'],
    2024: ['DURANGO'],
    2025: ['DURANGO'],
    2026: ['DURANGO'],
  },
  RAM: {
    2009: ['1500'], 2015: ['1500'], 2016: ['1500'], 2017: ['1500'], 2018: ['1500'],
    2021: ['1500'], 2022: ['1500'], 2023: ['1500'], 2024: ['1500'],
    2027: ['1500'],
  },
  CHEVROLET: {
    // C4 Corvette (1992-on: LT1 era; ZR-1 through 1995).
    1992: ['CORVETTE'], 1993: ['CORVETTE'], 1994: ['CORVETTE'], 1995: ['CORVETTE'], 1996: ['CORVETTE'],
    2005: ['CORVETTE'], 2006: ['CORVETTE'], 2007: ['CORVETTE'], 2008: ['CORVETTE'], 2009: ['CORVETTE'],
    2010: ['CAMARO', 'CORVETTE'], 2011: ['CAMARO', 'CORVETTE'], 2012: ['CAMARO', 'CORVETTE'], 2013: ['CAMARO', 'CORVETTE'],
    2014: ['CAMARO', 'CORVETTE'], 2015: ['CAMARO', 'CORVETTE'],
    2016: ['CAMARO', 'CORVETTE'], 2017: ['CAMARO', 'CORVETTE'],
    2018: ['CAMARO', 'CORVETTE'], 2019: ['CAMARO', 'CORVETTE'], 2020: ['CAMARO', 'CORVETTE'],
    2021: ['CAMARO', 'CORVETTE'], 2022: ['CAMARO', 'CORVETTE'], 2023: ['CAMARO', 'CORVETTE'],
    2024: ['CAMARO', 'CORVETTE'], 2025: ['CORVETTE'], 2026: ['CORVETTE'],
  },
  FORD: {
    2015: ['MUSTANG'], 2016: ['MUSTANG'],
    2017: ['F150', 'MUSTANG'], 2018: ['F150', 'MUSTANG'], 2019: ['F150', 'MUSTANG'], 2020: ['F150', 'MUSTANG'],
    2021: ['F150', 'MUSTANG'],
    // BRONCO entra em 2022, o ano de estreia do Raptor (só o Raptor está no sistema).
    2022: ['BRONCO', 'F150', 'MUSTANG'], 2023: ['BRONCO', 'F150', 'MUSTANG'], 2024: ['BRONCO', 'F150', 'MUSTANG'],
    2025: ['BRONCO', 'F150', 'MUSTANG'], 2026: ['BRONCO', 'F150', 'MUSTANG'],
  },
}

export const versionsByModelAndYear: Record<string, Record<number, string[]>> = {
  CHARGER: {
    1968: ['Base 5.2 V8', 'R/T 6.3 V8', 'R/T 7.0 V8 HEMI'],
    1969: ['Base 5.2 V8', '500 6.3 V8', 'R/T 6.3 V8', 'R/T 7.0 V8 HEMI', 'Daytona 6.6 V8', 'Daytona 7.0 V8 HEMI'],
    1970: ['Base 5.2 V8', '500 6.3 V8', 'R/T 6.3 V8', 'R/T 7.2 V8', 'R/T 7.0 V8 HEMI'],
    // LX generation (2006-2010): 5.7 HEMI = R/T, 6.1 HEMI = SRT8.
    // Daytona R/T and Super Bee are SPECIAL EDITIONS (see specialEditions), not trims.
    2006: ['R/T 5.7', 'SRT8 6.1'],
    2007: ['R/T 5.7', 'SRT8 6.1'],
    2008: ['R/T 5.7', 'SRT8 6.1'],
    2009: ['R/T 5.7', 'SRT8 6.1'],
    2010: ['R/T 5.7', 'SRT8 6.1'],
    // LD generation (2011-2014 pre-refresh): 5.7 HEMI = R/T, 6.4 HEMI = SRT8.
    2011: ['R/T 5.7', 'SRT8 6.4'],
    2012: ['R/T 5.7', 'SRT8 6.4'],
    2013: ['R/T 5.7', 'SRT8 6.4'],
    2014: ['R/T 5.7', 'SRT8 6.4'],
    // LD refresh (2015-2017): Scat Pack 6.4, SRT 392 6.4, SRT Hellcat 6.2 SC.
    2015: ['R/T 5.7', 'ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    2016: ['R/T 5.7', 'ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    2017: ['R/T 5.7', 'ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    2018: ['R/T 5.7', 'ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    // Charger REDEYE only exists 2021-2023 and is ALWAYS Widebody (verified 20/aug/2026;
    // the narrow Charger Hellcat itself ended after 2019). No 2019/2020 Charger Redeye.
    2019: ['R/T 5.7', 'ScatPack 6.4', 'ScatPack WideBody 6.4', 'SRT HellCat 6.2'],
    2020: ['R/T 5.7', 'ScatPack 6.4', 'ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2'],
    2021: ['R/T 5.7', 'ScatPack 6.4', 'ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye WideBody 6.2'],
    2022: ['R/T 5.7', 'ScatPack 6.4', 'ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye WideBody 6.2'],
    2023: ['R/T 5.7', 'ScatPack 6.4', 'ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye WideBody 6.2'],
  },
  VIPER: {
    1992: ['RT/10 8.0 V10'], 1993: ['RT/10 8.0 V10'], 1994: ['RT/10 8.0 V10'], 1995: ['RT/10 8.0 V10'],
    // Gen 5 (VX I): 640 hp in 2013-14 (sold as SRT Viper), 645 hp from 2015 (Dodge
    // Viper). GT and the GTC 1-of-1 program arrive 2015; TA is a standalone limited
    // model only in 2014 (1.0) and 2015 (2.0), then a GTC order package; ACR returns
    // 2016 (Extreme Aero = equipment package, not an edition); 2017 drops the GT.
    2013: ['SRT 8.4 V10', 'GTS 8.4 V10'],
    2014: ['SRT 8.4 V10', 'TA 8.4 V10', 'GTS 8.4 V10'],
    2015: ['SRT 8.4 V10', 'GT 8.4 V10', 'GTC 8.4 V10', 'GTS 8.4 V10', 'TA 8.4 V10'],
    2016: ['SRT 8.4 V10', 'GT 8.4 V10', 'GTC 8.4 V10', 'GTS 8.4 V10', 'ACR 8.4 V10'],
    2017: ['SRT 8.4 V10', 'GTC 8.4 V10', 'GTS 8.4 V10', 'ACR 8.4 V10'],
  },
  CHALLENGER: {
    // LC generation (2008-2014): 6.1 HEMI SRT8 (2008-2010), 6.4 HEMI SRT8/392 (2011-2014).
    2008: ['SRT8 6.1'],
    2009: ['R/T 5.7', 'SRT8 6.1'],
    2010: ['R/T 5.7', 'SRT8 6.1'],
    2011: ['R/T 5.7', 'SRT8 6.4'],
    2012: ['R/T 5.7', 'SRT8 6.4'],
    2013: ['R/T 5.7', 'SRT8 6.4'],
    2014: ['R/T 5.7', 'SRT8 6.4'],
    // LA refresh (2015-2017): Scat Pack 6.4, SRT 392 6.4, SRT Hellcat 6.2 SC.
    2015: ['R/T 5.7', 'R/T ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    2016: ['R/T 5.7', 'R/T ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    2017: ['R/T 5.7', 'R/T ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2'],
    2018: ['R/T 5.7', 'R/T ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT Demon 6.2'],
    2019: ['R/T 5.7', 'R/T ScatPack 6.4', 'R/T ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2'],
    2020: ['R/T 5.7', 'R/T ScatPack 6.4', 'R/T ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2', 'SRT HellCat RedEye SuperStock 6.2'],
    2021: ['R/T 5.7', 'R/T ScatPack 6.4', 'R/T ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2', 'SRT HellCat RedEye SuperStock 6.2'],
    2022: ['R/T 5.7', 'R/T ScatPack 6.4', 'R/T ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2', 'SRT HellCat RedEye SuperStock 6.2'],
    2023: ['R/T 5.7', 'R/T ScatPack 6.4', 'R/T ScatPack WideBody 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2', 'SRT HellCat RedEye SuperStock 6.2', 'SRT Demon 170 6.2'],
  },
  DURANGO: {
    2021: ['SRT HellCat 6.2'], 2023: ['SRT HellCat 6.2'], 2024: ['SRT HellCat 6.2'],
    2025: ['SRT HellCat 6.2'], 2026: ['SRT HellCat 6.2'],
  },
  CAMARO: {
    // Anos conferidos em 14/set/2026 (GM Authority, LSX Mag, Wikipedia 5ª/6ª geração):
    // o 1LE voltou na 5ª geração só em 2013 (até 2015) e na 6ª só em 2017; o ZL1 da 6ª
    // geração nasceu 2017 (2016 foi só SS); o ZL1 1LE é de 2018; o LT1 (V8 de entrada) é
    // de 2020. Nenhum ride dos 2 apps usava as combinações que saíram.
    2010: ['SS 6.2'],
    2011: ['SS 6.2'],
    2012: ['SS 6.2', 'ZL1 6.2 SC'],
    2013: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2 SC'],
    2014: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2 SC', 'Z/28 7.0'],
    2015: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2 SC', 'Z/28 7.0'],
    2016: ['SS 6.2'],
    2017: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2'],
    2018: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
    2019: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
    2020: ['LT1 6.2', 'SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
    2021: ['LT1 6.2', 'SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
    2022: ['LT1 6.2', 'SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
    2023: ['LT1 6.2', 'SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
    2024: ['LT1 6.2', 'SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2', 'ZL1 1LE 6.2'],
  },
  CORVETTE: {
    // C4 LT1 era. ZR-1 (LT5) through 1995. 1996 Grand Sport and Collector
    // Edition are SPECIAL EDITIONS on the base trim (see specialEditions).
    1992: ['Base 5.7', 'ZR-1 5.7'],
    1993: ['Base 5.7', 'ZR-1 5.7'],
    1994: ['Base 5.7', 'ZR-1 5.7'],
    1995: ['Base 5.7', 'ZR-1 5.7'],
    1996: ['Base 5.7'],
    2005: ['Base 6.0'],
    2006: ['Base 6.0', 'Z06 7.0'],
    2007: ['Base 6.0', 'Z06 7.0'],
    2008: ['Base 6.2', 'Z06 7.0'],
    2009: ['Base 6.2', 'Z06 7.0', 'ZR1 6.2 SC'],
    2010: ['Base 6.2', 'Grand Sport 6.2', 'Z06 7.0', 'ZR1 6.2 SC'],
    2011: ['Base 6.2', 'Grand Sport 6.2', 'Z06 7.0', 'ZR1 6.2 SC'],
    2012: ['Base 6.2', 'Grand Sport 6.2', 'Z06 7.0', 'ZR1 6.2 SC'],
    2013: ['Base 6.2', 'Grand Sport 6.2', 'Z06 7.0', 'ZR1 6.2 SC'],
    2014: ['Stingray 6.2'],
    2015: ['Stingray 6.2', 'Z06 6.2'],
    2016: ['Stingray 6.2', 'Z06 6.2'],
    2017: ['Stingray 6.2', 'Grand Sport 6.2', 'Z06 6.2'],
    2018: ['Stingray 6.2', 'Grand Sport 6.2', 'Z06 6.2'],
    2019: ['Stingray 6.2', 'Grand Sport 6.2', 'Z06 6.2', 'ZR1 6.2'],
    2020: ['Stingray 6.2'],
    2021: ['Stingray 6.2'],
    2022: ['Stingray 6.2'],
    2023: ['Stingray 6.2', 'Z06 5.5'],
    2024: ['Stingray 6.2', 'Z06 5.5', 'E-Ray 6.2'],
    2025: ['Stingray 6.2', 'Z06 5.5', 'E-Ray 6.2', 'ZR1 5.5TT'],
    2026: ['Stingray 6.2', 'Z06 5.5', 'E-Ray 6.2', 'ZR1 5.5TT'],
  },
  '1500': {
    2009: ['1500 5.7'], 2015: ['1500 5.7', '1500 Rebel 5.7'], 2016: ['1500 5.7', '1500 Rebel 5.7'],
    2017: ['1500 5.7', '1500 Rebel 5.7'], 2018: ['1500 5.7', '1500 Rebel 5.7'],
    // TRX: 6.2L supercharged Hellcat V8, 702 hp (2021-2024). The truck returns for
    // 2027 as the TRX SRT — same 6.2 SC HEMI pushed to 777 hp (smaller pulley,
    // revised valvetrain), first SRT-badged Ram since the '06 SRT-10.
    2021: ['TRX 6.2 SC'], 2022: ['TRX 6.2 SC'], 2023: ['TRX 6.2 SC'], 2024: ['TRX 6.2 SC'],
    2027: ['TRX SRT 6.2 SC'],
  },
  // Bronco Raptor ("Braptor"): 3.0L EcoBoost V6 biturbo, 418 hp, do lançamento (2022)
  // até hoje. Só o Raptor foi pedido — as versões de rua do Bronco não entram.
  BRONCO: {
    2022: ['3.0L TT V6 Raptor'],
    2023: ['3.0L TT V6 Raptor'],
    2024: ['3.0L TT V6 Raptor'],
    2025: ['3.0L TT V6 Raptor'],
    2026: ['3.0L TT V6 Raptor'],
  },
  F150: {
    2017: ['SuperSnake 5.0L SC'],
    2018: ['SuperSnake 5.0L SC', '5.0L V8'],
    2019: ['SuperSnake 5.0L SC', '5.0L V8'],
    2020: ['SuperSnake 5.0L SC', '5.0L V8'],
    2021: ['SuperSnake 5.0L SC', '5.0L V8'],
    2022: ['SuperSnake 5.0L SC', '5.0L V8'],
    2023: ['SuperSnake 5.0L SC', '5.0L V8', '5.2L SC V8 Raptor R'],
    2024: ['SuperSnake 5.0L SC', '5.0L V8', '5.2L SC V8 Raptor R'],
    2025: ['SuperSnake 5.0L SC', '5.0L V8', '5.2L SC V8 Raptor R'],
    2026: ['SuperSnake 5.0L SC', '5.0L V8', '5.2L SC V8 Raptor R'],
  },
  MUSTANG: {
    2015: ['GT 5.0'],
    2016: ['GT 5.0', 'Shelby GT350 5.2', 'Shelby GT350R 5.2'],
    2017: ['GT 5.0', 'Shelby GT350 5.2', 'Shelby GT350R 5.2'],
    2018: ['GT 5.0', 'Shelby GT350 5.2'],
    2019: ['GT 5.0', 'Bullitt 5.0', 'Shelby GT350 5.2', 'Shelby GT350R 5.2'],
    2020: ['GT 5.0', 'Bullitt 5.0', 'Shelby GT350 5.2', 'Shelby GT350R 5.2', 'Shelby GT500 5.2 SC'],
    2021: ['GT 5.0', 'Mach 1 5.0', 'Shelby GT500 5.2 SC'],
    2022: ['GT 5.0', 'Mach 1 5.0', 'Shelby GT500 5.2 SC'],
    2023: ['GT 5.0', 'Mach 1 5.0'],
    2024: ['GT 5.0', 'Dark Horse 5.0'],
    2025: ['GT 5.0', 'Dark Horse 5.0', 'GTD 5.2 SC'],
    2026: ['GT 5.0', 'Dark Horse 5.0', 'Dark Horse SC 5.2 SC', 'GTD 5.2 SC'],
  },
}

export const specialEditions: Record<string, string[]> = {
  // RS (RPO WRS) = pacote de aparência da 5ª geração (faróis HID com halo, lanternas RS), vendido sobre o SS
  // 2010–2015 e combinável com o 1LE (2013–2015): «SS/RS» = versão 'SS 6.2' + edição 'RS'; «SS/RS 1LE» = versão
  // 'SS 1LE 6.2' + edição 'RS'. Na 6ª geração (2016+) o RS só existiu nos LS/LT — o SS nunca teve, por isso não
  // entra. 1SS/2SS (nível de equipamento) não é camada do catálogo: fica só 'SS 6.2'. (21/12/2026)
  '2010-CAMARO-SS 6.2': ['None', 'RS', 'Synergy Green Edition', 'Transformers Edition', 'Indy Pace Car Edition'],
  '2011-CAMARO-SS 6.2': ['None', 'RS', 'Neiman Marcus Edition', 'Synergy Series'],
  '2012-CAMARO-SS 6.2': ['None', 'RS', '45th Anniversary', 'Transformers Edition', 'Honor and Valor Edition'],
  '2012-CAMARO-ZL1 6.2 SC': ['None', '45th Anniversary'],
  '2013-CAMARO-SS 6.2': ['None', 'RS', 'Dusk Edition', 'Hot Wheels Edition'],
  '2013-CAMARO-SS 1LE 6.2': ['None', 'RS', 'Hot Wheels Edition'],
  '2014-CAMARO-SS 6.2': ['None', 'RS', 'Spring Edition'],
  '2014-CAMARO-SS 1LE 6.2': ['None', 'RS'],
  '2015-CAMARO-SS 6.2': ['None', 'RS', 'Green Flash Edition', 'Commemorative Edition'],
  '2015-CAMARO-SS 1LE 6.2': ['None', 'RS', 'Green Flash Edition'],
  // "Fifty" package for the Camaro's 50th anniversary (2017 only) — Nightfall Gray
  // with orange accents. It was an appearance package on 2SS, never sold on the 1LE.
  '2017-CAMARO-SS 6.2': ['None', '50th Anniversary'],
  '2024-CAMARO-LT1 6.2': ['None', 'Panther Collector Edition'],
  '2024-CAMARO-SS 6.2': ['None', 'Panther Collector Edition'],
  '2024-CAMARO-ZL1 6.2': ['None', 'Panther Collector Edition'],
  // Ram 1500 TRX special editions (Level 1/Level 2 are equipment groups, NOT editions).
  // Viper Gen 5 — factory serialized editions (verified 20/aug/2026): Launch Edition
  // 150 ('13), Anodized Carbon 50 ('14), Ceramic Blue 40 ('15), and the 2017
  // farewells: 1:28 (28), VoooDoo II (31), GTS-R Commemorative (100), Snakeskin
  // (25 GTC + ACR batch), Dealer Edition (Tomball/Roanoke, 22 sold).
  '2013-VIPER-SRT 8.4 V10': ['None'],
  '2013-VIPER-GTS 8.4 V10': ['None', 'Launch Edition'],
  '2014-VIPER-SRT 8.4 V10': ['None'],
  '2014-VIPER-TA 8.4 V10': ['None'],
  '2014-VIPER-GTS 8.4 V10': ['None', 'Anodized Carbon'],
  '2015-VIPER-SRT 8.4 V10': ['None'],
  '2015-VIPER-GT 8.4 V10': ['None'],
  '2015-VIPER-GTC 8.4 V10': ['None'],
  '2015-VIPER-GTS 8.4 V10': ['None', 'Ceramic Blue Edition'],
  '2015-VIPER-TA 8.4 V10': ['None'],
  '2016-VIPER-SRT 8.4 V10': ['None'],
  '2016-VIPER-GT 8.4 V10': ['None'],
  '2016-VIPER-GTC 8.4 V10': ['None'],
  '2016-VIPER-GTS 8.4 V10': ['None'],
  '2016-VIPER-ACR 8.4 V10': ['None'],
  '2017-VIPER-SRT 8.4 V10': ['None'],
  '2017-VIPER-GTC 8.4 V10': ['None', 'Snakeskin Edition'],
  '2017-VIPER-GTS 8.4 V10': ['None'],
  '2017-VIPER-ACR 8.4 V10': ['None', '1:28 Edition', 'VoooDoo II Edition', 'GTS-R Commemorative Edition', 'Snakeskin Edition', 'Dodge Dealer Edition'],
  '2021-1500-TRX 6.2 SC': ['None', 'Launch Edition'],
  '2022-1500-TRX 6.2 SC': ['None', 'Ignition Edition', 'Sandblast Edition'],
  '2023-1500-TRX 6.2 SC': ['None', 'Havoc Edition', 'Lunar Edition'],
  '2024-1500-TRX 6.2 SC': ['None', 'Final Edition'],
  '2027-1500-TRX SRT 6.2 SC': ['None'],
  // C4 Corvette special editions.
  '1993-CORVETTE-Base 5.7': ['None', '40th Anniversary'],
  '1993-CORVETTE-ZR-1 5.7': ['None', '40th Anniversary'],
  '1995-CORVETTE-Base 5.7': ['None', 'Indy 500 Pace Car'],
  '1996-CORVETTE-Base 5.7': ['None', 'Grand Sport', 'Collector Edition'],
  '2023-CORVETTE-Stingray 6.2': ['None', '70th Anniversary'],
  '2023-CORVETTE-Z06 5.5': ['None', '70th Anniversary'],
  // Corvette C6 (2005-2013) special editions.
  '2007-CORVETTE-Z06 7.0': ['None', 'Ron Fellows ALMS GT1 Edition'],
  '2008-CORVETTE-Z06 7.0': ['None', '427 Limited Edition'],
  // GT1 Championship Edition (2009, 125 carros): 53 cupês e 17 conversíveis 4LT no Base e
  // 55 Z06 3LZ — Velocity Yellow ou Black (corvsport, conceptcarz; conferido 14/set/2026).
  '2009-CORVETTE-Base 6.2': ['None', 'GT1 Championship Edition'],
  '2009-CORVETTE-Z06 7.0': ['None', 'GT1 Championship Edition'],
  '2011-CORVETTE-Z06 7.0': ['None', 'Carbon Limited Edition'],
  '2012-CORVETTE-Base 6.2': ['None', 'Centennial Edition'],
  '2012-CORVETTE-Grand Sport 6.2': ['None', 'Centennial Edition'],
  '2012-CORVETTE-Z06 7.0': ['None', 'Centennial Edition'],
  '2012-CORVETTE-ZR1 6.2 SC': ['None', 'Centennial Edition'],
  '2013-CORVETTE-Base 6.2': ['None', '60th Anniversary'],
  '2013-CORVETTE-Grand Sport 6.2': ['None', '60th Anniversary'],
  '2013-CORVETTE-Z06 7.0': ['None', '60th Anniversary', '427 Collector Edition'],
  '2013-CORVETTE-ZR1 6.2 SC': ['None', '60th Anniversary'],
  // Charger LX/LD V8 special editions (appearance/limited packages on base trims).
  '2006-CHARGER-R/T 5.7': ['None', 'Daytona R/T'],
  '2007-CHARGER-R/T 5.7': ['None', 'Daytona R/T'],
  '2007-CHARGER-SRT8 6.1': ['None', 'Super Bee'],
  '2008-CHARGER-SRT8 6.1': ['None', 'Super Bee'],
  '2009-CHARGER-R/T 5.7': ['None', 'Daytona R/T'],
  '2012-CHARGER-SRT8 6.4': ['None', 'Super Bee'],
  '2013-CHARGER-R/T 5.7': ['None', 'Daytona'],
  '2013-CHARGER-SRT8 6.4': ['None', 'Super Bee'],
  '2014-CHARGER-R/T 5.7': ['None', 'Daytona'],
  '2014-CHARGER-SRT8 6.4': ['None', 'Super Bee'],
  '2017-CHARGER-R/T 5.7': ['None', 'Daytona'],
  '2017-CHARGER-ScatPack 6.4': ['None', 'Daytona 392'],
  '2018-CHARGER-R/T 5.7': ['None', 'Daytona'],
  '2018-CHARGER-ScatPack 6.4': ['None', 'Daytona 392'],
  // Challenger V8 special editions (appearance/limited packages on base trims).
  '2012-CHALLENGER-SRT8 6.4': ['None', 'Yellow Jacket'],
  '2014-CHALLENGER-R/T 5.7': ['None', 'Shaker', '100th Anniversary'],
  '2014-CHALLENGER-SRT8 6.4': ['None', 'Shaker'],
  '2015-CHALLENGER-R/T ScatPack 6.4': ['None', 'Shaker'],
  '2016-CHALLENGER-R/T ScatPack 6.4': ['None', 'Shaker'],
  '2017-CHALLENGER-R/T 5.7': ['None', 'T/A'],
  '2017-CHALLENGER-R/T ScatPack 6.4': ['None', 'T/A 392', 'Shaker'],
  '2018-CHALLENGER-R/T 5.7': ['None', 'T/A'],
  '2018-CHALLENGER-R/T ScatPack 6.4': ['None', 'T/A 392', 'Shaker'],
  '2019-CHALLENGER-R/T 5.7': ['None', 'T/A'],
  '2019-CHALLENGER-R/T ScatPack 6.4': ['None', '1320', 'T/A 392', 'Shaker'],
  '2020-CHALLENGER-R/T 5.7': ['None', 'T/A', '50th Anniversary'],
  '2020-CHALLENGER-R/T ScatPack 6.4': ['None', 'T/A 392', 'Shaker', '50th Anniversary'],
  '2021-CHALLENGER-R/T 5.7': ['None', 'T/A'],
  '2021-CHALLENGER-R/T ScatPack 6.4': ['None', 'T/A 392', 'Shaker'],
  '2022-CHALLENGER-R/T 5.7': ['None', 'T/A'],
  '2022-CHALLENGER-R/T ScatPack 6.4': ['None', 'T/A 392', 'Shaker'],
  // JailBreak (verified 20/aug/2026): born MY2022 as a $995 package on the Redeye
  // WIDEBODY only (both cars); MY2023 expanded — the Challenger offered 4 configs
  // (incl. narrow Hellcat/Redeye JailBreaks); every Charger JailBreak is Widebody.
  // Redeye JailBreak = 807 hp; base-Hellcat JailBreak stays 717 (no bump).
  '2022-CHALLENGER-SRT HellCat RedEye WideBody 6.2': ['None', 'JailBreak'],
  '2022-CHARGER-SRT HellCat RedEye WideBody 6.2': ['None', 'JailBreak'],
  '2023-CHALLENGER-R/T ScatPack 6.4': ['None', 'Swinger', 'Shakedown', 'Mopar Edition', 'T/A', 'Shaker'],
  '2023-CHALLENGER-R/T ScatPack WideBody 6.4': ['None', 'Swinger', 'Shakedown', 'Mopar Edition', 'T/A', 'Shaker'],
  '2023-CHALLENGER-SRT HellCat 6.2': ['None', 'Black Ghost', 'JailBreak'],
  '2023-CHALLENGER-SRT HellCat WideBody 6.2': ['None', 'Black Ghost', 'JailBreak'],
  '2023-CHALLENGER-SRT HellCat RedEye 6.2': ['None', 'JailBreak'],
  '2023-CHALLENGER-SRT HellCat RedEye WideBody 6.2': ['None', 'JailBreak'],
  '2023-CHARGER-ScatPack 6.4': ['None', 'Super Bee'],
  '2023-CHARGER-ScatPack WideBody 6.4': ['None', 'Super Bee'],
  '2023-CHARGER-SRT HellCat WideBody 6.2': ['None', 'JailBreak'],
  '2023-CHARGER-SRT HellCat RedEye WideBody 6.2': ['None', 'King Daytona', 'Daytona', 'JailBreak'],
  '2025-DURANGO-SRT HellCat 6.2': ['None', 'Silver Bullet', 'Hammerhead', 'Brass Monkey'],
  '2026-DURANGO-SRT HellCat 6.2': ['None', 'JailBreak'],
  // Ford Mustang (S550 2015-2023, S650 2024-2026) — appearance / limited packages.
  '2015-MUSTANG-GT 5.0': ['None', '50 Years Limited Edition'],
  '2017-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2019-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2020-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2020-MUSTANG-Shelby GT350 5.2': ['None', 'Heritage Edition'],
  '2020-MUSTANG-Shelby GT350R 5.2': ['None', 'Heritage Edition'],
  '2020-MUSTANG-Shelby GT500 5.2 SC': ['None', 'Handling Package', 'Carbon Fiber Track Pack'],
  '2021-MUSTANG-Mach 1 5.0': ['None', 'Handling Package'],
  '2021-MUSTANG-Shelby GT500 5.2 SC': ['None', 'Handling Package', 'Carbon Fiber Track Pack'],
  '2022-MUSTANG-GT 5.0': ['None', 'California Special', 'Ice White Edition'],
  '2022-MUSTANG-Mach 1 5.0': ['None', 'Handling Package'],
  '2022-MUSTANG-Shelby GT500 5.2 SC': ['None', 'Heritage Edition', 'Handling Package', 'Carbon Fiber Track Pack'],
  '2023-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2023-MUSTANG-Mach 1 5.0': ['None', 'Handling Package'],
  '2024-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2024-MUSTANG-Dark Horse 5.0': ['None', 'Appearance Package', 'Handling Package'],
  '2025-MUSTANG-GT 5.0': ['None', '60th Anniversary', 'California Special'],
  '2025-MUSTANG-Dark Horse 5.0': ['None', 'Appearance Package', 'Handling Package'],
  '2026-MUSTANG-Dark Horse 5.0': ['None', 'Appearance Package'],
}

const moparColors = ['B5 Blue', 'Destroyer Gray', 'F8 Green', 'Frostbite', 'Go Mango', 'Granite', 'Octane Red', 'Pitch Black', 'Plum Crazy', 'Sinamon Stick', 'Sublime', 'TorRed', 'Triple Nickel', 'White Knuckle']
const ramColors = ['Black', 'Bright White', 'Brilliant Black Crystal', 'Bright Silver Metallic', 'Deep Cherry Red Crystal', 'Maximum Steel Metallic', 'Granite Crystal Metallic', 'True Blue Pearl', 'Western Brown', 'Flame Red']
const fordColors = ['Agate Black', 'Oxford White', 'Star White', 'Rapid Red', 'Antimatter Blue', 'Atlas Blue', 'Carbonized Gray', 'Iconic Silver', 'Velocity Blue', 'Lead Foot', 'Magma Red', 'Shadow Black']
const durangoColors = ['Billet Silver', 'DB Black', 'Destroyer Gray', 'F8 Green', 'Granite Crystal', 'In-Violet', 'Octane Red', 'Reactor Blue', 'Redline', 'Vice White', 'White Knuckle']
const durangoColors2026 = ['Destroyer Gray', 'Diamond Black', 'Octane Red', 'Vapor Gray', 'White Knuckle']
const durangoColors2026JailBreak = ['Destroyer Gray', 'Diamond Black', 'Green Machine', 'Octane Red', 'Vapor Gray', 'White Knuckle']
const raptorRColors = ['Agate Black', 'Oxford White', 'Rapid Red', 'Atlas Blue', 'Carbonized Gray', 'Iconic Silver']
// Bronco Raptor: o Braptor caía na fordColors, que Mustang e F150 também usam — e
// Shelter Green Metallic é pintura de Bronco, não de Mustang. Lista própria, herdando
// a Ford genérica para não sumir com nenhuma cor que já dava pra escolher.
const broncoRaptorColors = [...fordColors, 'Shelter Green Metallic']
// Land Rover Defender colours (classic era — a representative selection).
const landRoverDefenderColors = ['Fuji White', 'Alaska White', 'Santorini Black', 'Corris Grey', 'Bonatti Grey', 'Stornoway Grey', 'Indus Silver', 'Keswick Green', 'Coniston Green', 'Epsom Green', 'Galway Green', 'Tamar Blue', 'Firenze Red', 'Yulong White']

// ── Land Rover Defender (classic / "original" Defender, 1990–2016, + 2018 Works V8) ──
// Wheelbase (90 / 110 / 130) × the engine of each era, plus the well-known limited
// editions. Injected into the year-keyed catalog maps (cars are shared across apps).
const defenderEngines = (y: number): string[] =>
  y <= 1994 ? ['200Tdi', 'V8 3.5']
    : y <= 1998 ? ['300Tdi', 'V8 3.9']
    : y <= 2006 ? ['Td5']
    : y <= 2011 ? ['2.4 TDCi']
    : ['2.2 TDCi']
for (let y = 1990; y <= 2016; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('LAND ROVER')) manufacturersByYear[y].push('LAND ROVER')
  brandsByManufacturerAndYear['LAND ROVER'] = brandsByManufacturerAndYear['LAND ROVER'] || {}
  brandsByManufacturerAndYear['LAND ROVER'][y] = ['LAND ROVER']
  modelsByBrandAndYear['LAND ROVER'] = modelsByBrandAndYear['LAND ROVER'] || {}
  modelsByBrandAndYear['LAND ROVER'][y] = ['DEFENDER']
  versionsByModelAndYear['DEFENDER'] = versionsByModelAndYear['DEFENDER'] || {}
  versionsByModelAndYear['DEFENDER'][y] = ['90', '110', '130'].flatMap((wb) => defenderEngines(y).map((e) => `${wb} ${e}`))
}
// 2018 Works V8 70th — limited Land Rover Classic build on the classic Defender body.
manufacturersByYear[2018] = manufacturersByYear[2018] || []
if (!manufacturersByYear[2018].includes('LAND ROVER')) manufacturersByYear[2018].push('LAND ROVER')
brandsByManufacturerAndYear['LAND ROVER'][2018] = ['LAND ROVER']
modelsByBrandAndYear['LAND ROVER'][2018] = ['DEFENDER']
versionsByModelAndYear['DEFENDER'][2018] = ['90 V8 5.0', '110 V8 5.0']
years.sort((a, b) => a - b)
// Limited / special editions — each built ON a base wheelbase+engine version.
Object.assign(specialEditions, {
  '1998-DEFENDER-90 V8 3.9': ['None', '50th Anniversary'],
  '2001-DEFENDER-90 Td5': ['None', 'Tomb Raider'],
  '2001-DEFENDER-110 Td5': ['None', 'Tomb Raider'],
  '2003-DEFENDER-110 Td5': ['None', 'G4 Challenge'],
  '2008-DEFENDER-90 2.4 TDCi': ['None', 'SVX 60th Anniversary'],
  '2008-DEFENDER-110 2.4 TDCi': ['None', 'SVX 60th Anniversary'],
  '2015-DEFENDER-90 2.2 TDCi': ['None', 'Heritage', 'Adventure', 'Autobiography'],
  '2015-DEFENDER-110 2.2 TDCi': ['None', 'Heritage', 'Adventure', 'Autobiography'],
  '2016-DEFENDER-90 2.2 TDCi': ['None', 'Heritage', 'Adventure', 'Autobiography'],
  '2016-DEFENDER-110 2.2 TDCi': ['None', 'Heritage', 'Adventure', 'Autobiography'],
  '2018-DEFENDER-90 V8 5.0': ['None', 'Works V8 70th'],
  '2018-DEFENDER-110 V8 5.0': ['None', 'Works V8 70th'],
})

// ── BMW M5 E60 (S85 5.0 V10, 2006–2010 — sedã) ────────────────────────────────────
// A carroceria saiu da versão em 14/set/2026 («prefiro o body separado»): o código do
// chassi fica, a palavra Sedan vai para rides.body_style — ver a seção CARROCERIA.
// O M5 Touring E61 (2007–2010, 1.025 feitos) SAIU do catálogo em 14/set/2026: nunca foi
// vendido nos EUA (bmwblog, Jalopnik), de onde vêm os carros dos 2 apps, e nenhum ride o
// usava. Se um aparecer, volta.
const bmwM5E60Colors = ['Silverstone II', 'Interlagos Blue', 'Sepang Bronze', 'Indianapolis Red', 'Carbon Black', 'Jet Black', 'Alpine White', 'Titanium Silver', 'Space Grey', 'Monaco Blue', 'Mineral Silver', 'Stratus Grey']
for (let y = 2006; y <= 2010; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('BMW')) manufacturersByYear[y].push('BMW')
  brandsByManufacturerAndYear['BMW'] = brandsByManufacturerAndYear['BMW'] || {}
  brandsByManufacturerAndYear['BMW'][y] = ['BMW']
  modelsByBrandAndYear['BMW'] = modelsByBrandAndYear['BMW'] || {}
  modelsByBrandAndYear['BMW'][y] = ['M5']
  versionsByModelAndYear['M5'] = versionsByModelAndYear['M5'] || {}
  versionsByModelAndYear['M5'][y] = ['E60 5.0 V10']
}
years.sort((a, b) => a - b)

// ── BMW M5 F10 (S63TU 4.4 TT V8, 2011–2016 — sedan only) ───────────────────────
// Base 560 hp; the ongoing Competition Package (575 hp, 2013+) and the limited
// runs — 30 Jahre M5 (2014, 600 hp), US Pure Metal Silver Edition (2015), and the
// final Competition Edition (2016, 600 hp) — all live in specialEditions on the
// base F10 trim (per the special-editions rule).
const bmwM5F10Colors = ['Alpine White', 'Black Sapphire', 'Jet Black', 'Carbon Black', 'Space Grey', 'Singapore Grey', 'Silverstone II', 'Monte Carlo Blue', 'San Marino Blue', 'Sakhir Orange', 'Frozen Black', 'Frozen Grey', 'Frozen Blue', 'Frozen Red', 'Pure Metal Silver']
for (let y = 2011; y <= 2016; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('BMW')) manufacturersByYear[y].push('BMW')
  brandsByManufacturerAndYear['BMW'] = brandsByManufacturerAndYear['BMW'] || {}
  brandsByManufacturerAndYear['BMW'][y] = ['BMW']
  modelsByBrandAndYear['BMW'] = modelsByBrandAndYear['BMW'] || {}
  // M5 generations don't overlap by year, so each year maps to exactly one M5.
  modelsByBrandAndYear['BMW'][y] = ['M5']
  versionsByModelAndYear['M5'] = versionsByModelAndYear['M5'] || {}
  versionsByModelAndYear['M5'][y] = ['F10 4.4 TT V8']   // sedã (body_style), o único F10 M5
}
years.sort((a, b) => a - b)
// F10 M5 limited editions + the Competition Package — special editions on the base trim.
Object.assign(specialEditions, {
  '2013-M5-F10 4.4 TT V8': ['None', 'Competition Package'],
  '2014-M5-F10 4.4 TT V8': ['None', 'Competition Package', '30 Jahre M5'],
  '2015-M5-F10 4.4 TT V8': ['None', 'Competition Package', 'Pure Metal Silver Edition'],
  '2016-M5-F10 4.4 TT V8': ['None', 'Competition Package', 'Competition Edition'],
})

// ── BMW M3 G80 (S58 3.0 TT I6, 2021– — sedan; CS from 2024) ─────────────────────
// Trims = the powertrain variants (per the special-editions rule). The limited
// M3 CS lives in specialEditions on the Competition xDrive it is built from.
const bmwM3G80Colors = ['Alpine White', 'Black Sapphire', 'Brooklyn Grey', 'Skyscraper Grey', 'Mineral White', 'Portimao Blue', 'Tanzanite Blue', 'Toronto Red', 'Sao Paulo Yellow', 'Isle of Man Green', 'Oxford Green', 'Aventurine Red', 'Twilight Purple', 'Frozen Portimao Blue', 'Frozen Brooklyn Grey', 'Frozen Deep Green', 'Frozen Tanzanite Blue']
// The CS ships in its own short list (Frozen Solid White and Signal Green are CS-only).
const bmwM3CSColors = ['Frozen Solid White', 'Sapphire Black', 'Brooklyn Grey', 'Signal Green']
const bmwM3G80Versions = (y: number): string[] => {
  // Base (6MT, RWD, 473 hp) + Competition (8AT, RWD, 503 hp) from 2021;
  // Competition xDrive (AWD, 503 hp) added 2022.
  const v = ['Base 3.0 TT I6', 'Competition 3.0 TT I6']
  if (y >= 2022) v.push('Competition xDrive 3.0 TT I6')
  return v
}
for (let y = 2021; y <= 2026; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('BMW')) manufacturersByYear[y].push('BMW')
  brandsByManufacturerAndYear['BMW'] = brandsByManufacturerAndYear['BMW'] || {}
  brandsByManufacturerAndYear['BMW'][y] = ['BMW']
  modelsByBrandAndYear['BMW'] = modelsByBrandAndYear['BMW'] || {}
  modelsByBrandAndYear['BMW'][y] = ['M3']
  versionsByModelAndYear['M3'] = versionsByModelAndYear['M3'] || {}
  versionsByModelAndYear['M3'][y] = bmwM3G80Versions(y)
}
years.sort((a, b) => a - b)
// M3 CS (543 hp, xDrive) — a special edition of the Competition xDrive, 2024+.
Object.assign(specialEditions, {
  '2024-M3-Competition xDrive 3.0 TT I6': ['None', 'CS'],
  '2025-M3-Competition xDrive 3.0 TT I6': ['None', 'CS'],
  '2026-M3-Competition xDrive 3.0 TT I6': ['None', 'CS'],
})

// ── BMW X6, last generation (G06 2020– ; X6 M is the F96) ──────────────────────
// The V8 range only — the 40i/xDrive40i is the 3.0 turbo six and the M50d a diesel,
// neither belongs in a V8 shop's book.
//
//   M50i        4.4 TT V8 (N63), 523 hp — 2020–2022
//   M60i        4.4 TT V8 (S68) mild hybrid, 523 hp — from the 2023 LCI on
//   M           4.4 TT V8 (S63), 600 hp — F96, until the LCI dropped it
//   M Competition  same S63 at 617 hp (625 after the LCI) — runs the whole range
//
// Appends instead of assigning: the M3 G80 block above SETS modelsByBrandAndYear
// for these same years, so overwriting here would wipe the M3 off the dropdown.
const bmwX6G06Colors = ['Alpine White', 'Black Sapphire', 'Carbon Black', 'Mineral White', 'Dravit Grey', 'Manhattan Metallic', 'Phytonic Blue', 'Marina Bay Blue', 'Tanzanite Blue', 'Ametrin', 'Toronto Red', 'Donington Grey', 'Frozen Marina Bay Blue', 'Frozen Black']
const bmwX6V8Versions = (y: number): string[] => {
  const v: string[] = []
  if (y >= 2020 && y <= 2022) v.push('M50i 4.4 TT V8')
  if (y >= 2023) v.push('M60i 4.4 TT V8')
  if (y >= 2020 && y <= 2023) v.push('M 4.4 TT V8')
  v.push('M Competition 4.4 TT V8')
  return v
}
for (let y = 2020; y <= 2026; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('BMW')) manufacturersByYear[y].push('BMW')
  brandsByManufacturerAndYear['BMW'] = brandsByManufacturerAndYear['BMW'] || {}
  brandsByManufacturerAndYear['BMW'][y] = brandsByManufacturerAndYear['BMW'][y] || []
  if (!brandsByManufacturerAndYear['BMW'][y].includes('BMW')) brandsByManufacturerAndYear['BMW'][y].push('BMW')
  modelsByBrandAndYear['BMW'] = modelsByBrandAndYear['BMW'] || {}
  modelsByBrandAndYear['BMW'][y] = modelsByBrandAndYear['BMW'][y] || []
  if (!modelsByBrandAndYear['BMW'][y].includes('X6')) modelsByBrandAndYear['BMW'][y].push('X6')
  versionsByModelAndYear['X6'] = versionsByModelAndYear['X6'] || {}
  versionsByModelAndYear['X6'][y] = bmwX6V8Versions(y)
}
years.sort((a, b) => a - b)

// ── Porsche 911 (997.1) Turbo (2007–2009) ───────────────────────────────────────
// 3.6L twin-turbo flat-6 (480 hp). Coupe from 2007, Cabriolet added 2008. There is no
// 997.1 Turbo S (the Turbo S arrives with the 997.2). Era's Porsche colour palette.
// Carroceria fora da versão desde 14/set/2026: um trim só, 'Turbo 3.6 H6', e Coupe /
// Cabriolet em rides.body_style (seção CARROCERIA).
const porsche997TurboColors = ['Black', 'Basalt Black Metallic', 'Arctic Silver Metallic', 'GT Silver Metallic', 'Meteor Grey Metallic', 'Atlas Grey Metallic', 'Carrara White', 'Guards Red', 'Speed Yellow', 'Cobalt Blue Metallic', 'Midnight Blue Metallic', 'Malachite Green Metallic', 'Macadamia Metallic']
for (let y = 2007; y <= 2009; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('PORSCHE')) manufacturersByYear[y].push('PORSCHE')
  brandsByManufacturerAndYear['PORSCHE'] = brandsByManufacturerAndYear['PORSCHE'] || {}
  brandsByManufacturerAndYear['PORSCHE'][y] = ['PORSCHE']
  modelsByBrandAndYear['PORSCHE'] = modelsByBrandAndYear['PORSCHE'] || {}
  modelsByBrandAndYear['PORSCHE'][y] = ['911']
  versionsByModelAndYear['911'] = versionsByModelAndYear['911'] || {}
  versionsByModelAndYear['911'][y] = ['Turbo 3.6 H6']
}
years.sort((a, b) => a - b)

// ── Mercedes-AMG S63 — geração W222 (a "geração da 2015", anos-modelo 2014–2021) ──
// UMA geração, TRÊS carrocerias irmãs sobre o mesmo chassi: sedã de batalha longa V222
// (nos EUA só veio a longa), cupê C217 e conversível A217. O facelift apresentado em
// abr/2017 e em linha desde jul/2017 (= ano-modelo 2018) NÃO abre geração nova — o
// chassi continua W222/C217/A217 —, mas troca o que define trim nesta casa: o motor
// (M157 5.5 biturbo, 577 hp / 664 lb-ft → M177 4.0 biturbo, 603 hp / mesmos 664 lb-ft),
// o câmbio (AMG SPEEDSHIFT MCT 7G → 9G) e o nome da tração (4MATIC → 4MATIC+). Por isso
// a geração rende SEIS versões: 3 carrocerias × 2 fases de motor, e não um "modelo
// facelift" separado.
// CARROCERIA FORA DA VERSÃO (14/set/2026, Márcio: «prefiro o body separado»): o código do
// chassi continua na versão (V222 / C217 / A217 são carros diferentes, com peça diferente),
// mas a palavra Sedan / Coupe / Cabriolet foi para rides.body_style — ver CARROCERIA.
// As janelas de ano-modelo americanas NÃO batem entre as carrocerias, e é isso que o
// mapa por ano resolve: sedã 2014–2020 (não existe S63 sedã 2021 — o W223 assumiu),
// cupê 2015–2021, conversível 2017–2021. Um loop único 2014–2021 para as três criaria
// um sedã 2021 que nunca existiu.
// Só a linha AMERICANA entra, e nela a S63 dessa geração foi SEMPRE 4MATIC. As S63 RWD
// (cupê europeu confirmado, sedã curto europeu) e o sedã de batalha curta W222 ficaram
// deliberadamente de fora: são linha que ninguém da oficina escolheria e ainda abririam
// a porta para alguém carimbar como traseiro um carro que é integral. A tração vai
// escrita na versão justamente para deixar isso explícito na tela do ride.
// Série limitada e pacote de aparência NÃO viram trim (lei das edições especiais):
// nenhuma delas mexeu em motor, carroceria ou tração. Edition 1 (cupê 2015, pintura
// designo Alanite Grey Magno amarrada), Edition 130 (conversível 2017, 130 unidades no
// mundo, Alubeam Silver — cor que nenhuma outra S63 da geração teve) e Yellow Night
// Edition (cupê 2018, só nos dois magno) vivem em specialEditions do trim base, com a
// pintura forçada em colorsByConfiguration.
const mercedesS63W222Colors = ['Black', 'Obsidian Black Metallic', 'Magnetite Black Metallic', 'Ruby Black Metallic', 'Iridium Silver Metallic', 'Diamond Silver Metallic', 'Palladium Silver Metallic', 'Dune Silver Metallic', 'Selenite Grey Metallic', 'Anthracite Blue Metallic', 'Lunar Blue Metallic', 'Emerald Green Metallic', 'Verde Brook Metallic', 'designo Diamond White Metallic', 'designo Mocha Black Metallic', 'designo Cashmere White Magno', 'designo Alanite Grey Magno', 'designo Selenite Grey Magno', 'designo Night Black Magno', 'designo MANUFAKTUR Arabian Grey', "designo MANUFAKTUR Cote d'Azur Dark Blue Metallic", "designo MANUFAKTUR Cote d'Azur Light Blue Metallic", 'designo MANUFAKTUR Deep Green', 'designo MANUFAKTUR Graphite Metallic', 'designo MANUFAKTUR Midnight Blue', 'designo MANUFAKTUR Teide Light Grey']
const mercedesS63W222Versions = (y: number): string[] => {
  const v: string[] = []
  // Sedã V222 (batalha longa): entra no MY2014 e MORRE no MY2020.
  if (y <= 2017) v.push('V222 5.5 TT V8 4MATIC')
  else if (y <= 2020) v.push('V222 4.0 TT V8 4MATIC+')
  // Cupê C217: estreia MY2015 e segue até MY2021, um ano além do sedã.
  if (y >= 2015 && y <= 2017) v.push('C217 5.5 TT V8 4MATIC')
  if (y >= 2018) v.push('C217 4.0 TT V8 4MATIC+')
  // Conversível A217: o ano-modelo americano da S63 cabrio só começa em 2017 — o M157
  // pega um único ano antes de o facelift trocar o motor.
  if (y === 2017) v.push('A217 5.5 TT V8 4MATIC')
  if (y >= 2018) v.push('A217 4.0 TT V8 4MATIC+')
  return v
}
for (let y = 2014; y <= 2021; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MERCEDES-BENZ')) manufacturersByYear[y].push('MERCEDES-BENZ')
  // Anexa em vez de atribuir: o bloco do 300 SEL (fim do arquivo) ATRIBUI array literal
  // nesses mesmos mapas. Hoje os anos não se cruzam (1968–1972 × 2014–2021), mas a
  // próxima Mercedes cadastrada nesta faixa apagaria a S63 em silêncio se aqui fosse
  // atribuição — união é a única forma segura.
  brandsByManufacturerAndYear['MERCEDES-BENZ'] = brandsByManufacturerAndYear['MERCEDES-BENZ'] || {}
  brandsByManufacturerAndYear['MERCEDES-BENZ'][y] = brandsByManufacturerAndYear['MERCEDES-BENZ'][y] || []
  if (!brandsByManufacturerAndYear['MERCEDES-BENZ'][y].includes('MERCEDES-BENZ')) brandsByManufacturerAndYear['MERCEDES-BENZ'][y].push('MERCEDES-BENZ')
  modelsByBrandAndYear['MERCEDES-BENZ'] = modelsByBrandAndYear['MERCEDES-BENZ'] || {}
  modelsByBrandAndYear['MERCEDES-BENZ'][y] = modelsByBrandAndYear['MERCEDES-BENZ'][y] || []
  if (!modelsByBrandAndYear['MERCEDES-BENZ'][y].includes('S63 AMG')) modelsByBrandAndYear['MERCEDES-BENZ'][y].push('S63 AMG')
  versionsByModelAndYear['S63 AMG'] = versionsByModelAndYear['S63 AMG'] || {}
  versionsByModelAndYear['S63 AMG'][y] = mercedesS63W222Versions(y)
}
years.sort((a, b) => a - b)
// As três edições confirmadas da geração, cada uma no ANO e na CARROCERIA em que saiu.
// A Edition 130 é do conversível e a Edition 1 / Yellow Night são do cupê — por isso
// nenhuma chave de sedã aparece aqui.
// Fora de propósito: 'Exclusive Edition' (MY2019) existe na Classe S cupê/cabrio, mas
// não se confirmou se cobria a AMG S63 ou só a S560 — não se chuta edição. 'S63 Final
// Edition' aparece em um único blog e a descrição é a da S65 Final Edition (V12, outro
// carro) — tratada como confusão. 'Grand Edition' é acabamento de S 560 e SL, não da S63.
Object.assign(specialEditions, {
  '2015-S63 AMG-C217 5.5 TT V8 4MATIC': ['None', 'Edition 1'],
  '2017-S63 AMG-A217 5.5 TT V8 4MATIC': ['None', 'Edition 130'],
  // Yellow Night Edition: janela de pedido de seis meses, abriu o facelift do cupê. Só
  // se achou preço em euro — a confirmação de venda nos EUA segue pendente.
  '2018-S63 AMG-C217 4.0 TT V8 4MATIC+': ['None', 'Yellow Night Edition'],
})

// ── F-body 4th Gen — Camaro Z28/SS + Firebird Formula/Trans Am (1993–2002, V8 only) ──
// LT1 350 through 1997; LS1 5.7 from 1998. Camaro: Z28 every year, SLP-built SS from
// 1996. Firebird: Formula and Trans Am; WS6 Ram Air, Firehawk (SLP) and the
// anniversary cars live in specialEditions (per the special-editions rule). Shared
// per-year GM F-body palette — best-effort, confirm if needed.
const fbodyGen4ColorsByYear: Record<number, string[]> = {
  1993: ['Arctic White', 'Black', 'Bright Red', 'Purple Pearl Metallic', 'Medium Quasar Blue Metallic', 'Dark Green-Gray Metallic'],
  1994: ['Arctic White', 'Black', 'Bright Red', 'Purple Pearl Metallic', 'Polo Green Metallic', 'Bright Teal Metallic', 'Dark Green-Gray Metallic'],
  1995: ['Arctic White', 'Black', 'Bright Red', 'Purple Pearl Metallic', 'Polo Green Metallic', 'Bright Teal Metallic', 'Dark Green-Gray Metallic', 'Sebring Silver Metallic', 'Mystic Teal Metallic'],
  1996: ['Arctic White', 'Black', 'Bright Red', 'Polo Green Metallic', 'Bright Teal Metallic', 'Sebring Silver Metallic', 'Cayenne Red Metallic', 'Mystic Teal Metallic'],
  1997: ['Arctic White', 'Black', 'Bright Red', 'Polo Green Metallic', 'Sebring Silver Metallic', 'Cayenne Red Metallic', 'Bright Purple Metallic'],
  1998: ['Arctic White', 'Black', 'Bright Rally Red', 'Bright Purple Metallic', 'Navy Blue Metallic', 'Sebring Silver Metallic', 'Sport Gold Metallic'],
  1999: ['Arctic White', 'Black', 'Bright Rally Red', 'Bright Purple Metallic', 'Navy Blue Metallic', 'Light Pewter Metallic', 'Hugger Gold Metallic'],
  2000: ['Arctic White', 'Black', 'Bright Rally Red', 'Navy Blue Metallic', 'Light Pewter Metallic', 'Monterey Maroon Metallic', 'Mystic Teal Metallic'],
  2001: ['Arctic White', 'Black', 'Bright Rally Red', 'Navy Blue Metallic', 'Light Pewter Metallic', 'Monterey Maroon Metallic', 'Sunset Orange Metallic'],
  2002: ['Arctic White', 'Black', 'Bright Rally Red', 'Navy Blue Metallic', 'Light Pewter Metallic', 'Sunset Orange Metallic', 'Sebring Silver Metallic'],
}
const camaroGen4Versions = (y: number): string[] => {
  const v = ['Z28 5.7 V8']           // LT1 through '97, LS1 from '98
  if (y >= 1996) v.push('SS 5.7 V8') // SLP-built through '97, factory from '98
  return v
}
const firebirdGen4Versions = (): string[] => ['Formula 5.7 V8', 'Trans Am 5.7 V8']
for (let y = 1993; y <= 2002; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  for (const b of ['CHEVROLET', 'PONTIAC']) {
    if (!brandsByManufacturerAndYear['GM'][y].includes(b)) brandsByManufacturerAndYear['GM'][y].push(b)
  }
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = modelsByBrandAndYear['CHEVROLET'][y] || []
  if (!modelsByBrandAndYear['CHEVROLET'][y].includes('CAMARO')) modelsByBrandAndYear['CHEVROLET'][y].push('CAMARO')
  modelsByBrandAndYear['PONTIAC'] = modelsByBrandAndYear['PONTIAC'] || {}
  modelsByBrandAndYear['PONTIAC'][y] = modelsByBrandAndYear['PONTIAC'][y] || []
  if (!modelsByBrandAndYear['PONTIAC'][y].includes('FIREBIRD')) modelsByBrandAndYear['PONTIAC'][y].push('FIREBIRD')
  versionsByModelAndYear['CAMARO'] = versionsByModelAndYear['CAMARO'] || {}
  versionsByModelAndYear['CAMARO'][y] = [...(versionsByModelAndYear['CAMARO'][y] || []), ...camaroGen4Versions(y)]
  versionsByModelAndYear['FIREBIRD'] = versionsByModelAndYear['FIREBIRD'] || {}
  versionsByModelAndYear['FIREBIRD'][y] = [...(versionsByModelAndYear['FIREBIRD'][y] || []), ...firebirdGen4Versions()]
}
years.sort((a, b) => a - b)
// Camaro: 1LE track pkg; '97 30th and '02 35th Anniversary. Firebird: WS6 Ram Air
// (Trans Am '96+), Firehawk (SLP, on the Formula), '94 25th and '99 30th Anniversary.
for (let y = 1993; y <= 2002; y++) {
  const camaroZ28SE = ['None', '1LE']
  if (y === 1997) camaroZ28SE.push('30th Anniversary')
  specialEditions[`${y}-CAMARO-Z28 5.7 V8`] = camaroZ28SE
  if (y >= 1996) specialEditions[`${y}-CAMARO-SS 5.7 V8`] = y === 2002 ? ['None', '35th Anniversary'] : ['None']
  const taSE = ['None']
  if (y >= 1996) taSE.push('WS6 Ram Air')
  if (y === 1994) taSE.push('25th Anniversary')
  if (y === 1999) taSE.push('30th Anniversary')
  specialEditions[`${y}-FIREBIRD-Trans Am 5.7 V8`] = taSE
  specialEditions[`${y}-FIREBIRD-Formula 5.7 V8`] = ['None', 'Firehawk (SLP)']
}

// ── Firebird Trans Am Gens 1–3 (1969–1992) — every Trans Am ever made ───────────
// Versions = the real engines (Ram Air III/IV, 455 HO, SD-455, W72 "T/A 6.6",
// Olds 403, 301/Turbo 4.9, Cross-Fire, L69 H.O., TPI, GTA 5.7, the '89 Turbo 3.8).
// Bandit black-golds, anniversaries and pace cars live in specialEditions (per the
// special-editions rule). Per-year factory palettes — best-effort from paint charts.
const firebirdGen12ColorsByYear: Record<number, string[]> = {
  1969: ['Cameo White', 'Starlight Black', 'Carousel Red', 'Matador Red', 'Liberty Blue', 'Warwick Blue', 'Crystal Turquoise', 'Limelight Green', 'Midnight Green', 'Palladium Silver'],
  1970: ['Polar White', 'Palladium Silver', 'Lucerne Blue', 'Bermuda Blue', 'Atoll Blue', 'Verdoro Green', 'Goldenrod Yellow', 'Granada Gold', 'Castilian Bronze', 'Cardinal Red'],
  1971: ['Cameo White', 'Nordic Silver', 'Starlight Black', 'Adriatic Blue', 'Lucerne Blue', 'Limekist Green', 'Quezal Gold', 'Sandalwood', 'Castilian Bronze', 'Cardinal Red'],
  1972: ['Cameo White', 'Revere Silver', 'Adriatic Blue', 'Lucerne Blue', 'Julep Green', 'Wilderness Green', 'Brittany Beige', 'Monarch Yellow', 'Sundance Orange', 'Cardinal Red'],
  1973: ['Cameo White', 'Ascot Silver', 'Regatta Blue', 'Admiralty Blue', 'Brewster Green', 'Golden Olive', 'Sunlight Yellow', 'Valencia Gold', 'Navajo Orange', 'Buccaneer Red'],
  1974: ['Cameo White', 'Ascot Silver', 'Regatta Blue', 'Admiralty Blue', 'Pinehurst Green', 'Sunstorm Yellow', 'Denver Gold', 'Fire Coral Bronze', 'Honduras Maroon', 'Buccaneer Red'],
  1975: ['Cameo White', 'Sterling Silver', 'Stellar Blue', 'Arctic Blue', 'Bimini Blue', 'Alpine Green', 'Sunstorm Yellow', 'Sandstone', 'Honduras Maroon', 'Buccaneer Red'],
  1976: ['Cameo White', 'Sterling Silver', 'Starlight Black', 'Athena Blue', 'Polaris Blue', 'Metalime Green', 'Goldenrod Yellow', 'Buckskin', 'Firethorn Red', 'Carousel Red'],
  1977: ['Cameo White', 'Sterling Silver', 'Starlight Black', 'Glacier Blue', 'Nautilus Blue', 'Bahia Green', 'Goldenrod Yellow', 'Mojave Tan', 'Mandarin Orange', 'Buccaneer Red'],
  1978: ['Cameo White', 'Platinum', 'Starlight Black', 'Glacier Blue', 'Martinique Blue', 'Berkshire Green', 'Solar Gold', 'Sundance Yellow', 'Redbird Red', 'Mayan Red'],
  1979: ['Cameo White', 'Platinum', 'Starlight Black', 'Atlantis Blue', 'Nocturne Blue', 'Solar Gold', 'Sundance Yellow', 'Sierra Copper', 'Heritage Brown', 'Mayan Red'],
  1980: ['Cameo White', 'Platinum', 'Starlight Black', 'Tahoe Blue', 'Nightwatch Blue', 'Tahitian Yellow', 'Solar Gold', 'Francisco Red', 'Fiero Bronze', 'Ontario Gray'],
  1981: ['Cameo White', 'Stardust Silver', 'Starlight Black', 'Nightwatch Blue', 'Tahitian Yellow', 'Dorado Gold', 'Navajo Orange', 'Spectra Red', 'Autumn Maroon', 'Ontario Gray'],
}
const firebirdGen3ColorsByYear: Record<number, string[]> = {
  1982: ['White', 'Silver Metallic', 'Black', 'Light Blue Metallic', 'Dark Blue Metallic', 'Light Jadestone Metallic', 'Dark Jadestone Metallic', 'Gold Wing Metallic', 'Dark Gold Metallic', 'Spectra Red', 'Dark Claret Metallic', 'Dark Charcoal Metallic'],
  1983: ['White', 'Silver Sand Metallic', 'Black', 'Light Royal Blue Metallic', 'Medium Dark Royal Blue Metallic', 'Gold Wing Metallic', 'Light Briar Brown Metallic', 'Dark Briar Brown Metallic', 'Spectra Red', 'Midnight Sand Gray Metallic'],
  1984: ['White', 'Silver Sand Metallic', 'Black', 'Light Royal Blue Metallic', 'Medium Dark Royal Blue Metallic', 'Frost Beige', 'Light Briar Brown Metallic', 'Dark Gold Wing Metallic', 'Dark Briar Brown Metallic', 'Spectra Red', 'Midnight Sand Gray Metallic'],
  1985: ['White', 'Silver Metallic', 'Medium Gray Metallic', 'Black', 'Dark Blue Metallic', 'Bright Blue Metallic', 'Yellow Gold', 'Yellow Beige', 'Light Chestnut Metallic', 'Russet Metallic', 'Blaze Red', 'Dark Red Metallic'],
  1986: ['White', 'Black', 'Silver Metallic', 'Bright Blue Metallic', 'Black Sapphire Metallic', 'Yellow Gold', 'Champagne Gold Metallic', 'Russet Metallic', 'Midnight Russet Metallic', 'Flame Red Metallic', 'Bright Red', 'Gunmetal Metallic'],
  1987: ['White', 'Black', 'Silver Metallic', 'Bright Blue Metallic', 'Black Sapphire Metallic', 'Yellow Gold', 'Champagne Gold Metallic', 'Midnight Russet Metallic', 'Flame Red Metallic', 'Bright Red', 'Gunmetal Metallic'],
  1988: ['White', 'Black', 'Silver Metallic', 'Medium Maui Blue Metallic', 'Yellow Gold', 'Medium Orange Metallic', 'Flame Red Metallic', 'Bright Red', 'Gunmetal Metallic'],
  1989: ['White', 'Black', 'Medium Maui Blue Metallic', 'Flame Red Metallic', 'Bright Red', 'Medium Rosewood Metallic', 'Gunmetal Metallic', 'Bright Blue Metallic'],
  1990: ['White', 'Black', 'Medium Maui Blue Metallic', 'Brilliant Red Metallic', 'Bright Red', 'Gunmetal Metallic', 'Bright Blue Metallic'],
  1991: ['Arctic White', 'Black', 'Medium Maui Blue Metallic', 'Dark Teal Metallic', 'Medium Green Metallic', 'Brilliant Red Metallic', 'Bright Red', 'Gunmetal Metallic', 'Ultra Blue Metallic'],
  1992: ['Arctic White', 'Black', 'Dark Jade Gray Metallic', 'Dark Aqua Metallic', 'Medium Green Metallic', 'Jamaica Yellow', 'Brilliant Red Metallic', 'Medium Quasar Blue Metallic', 'Bright Red'],
}
const transAmVersionsByYear = (y: number): string[] => {
  if (y <= 1970) return ['Trans Am Ram Air III 6.6 V8', 'Trans Am Ram Air IV 6.6 V8']
  if (y <= 1972) return ['Trans Am 455 HO 7.5 V8']
  if (y === 1973) return ['Trans Am 7.5 V8', 'Trans Am SD-455 7.5 V8']
  if (y === 1974) return ['Trans Am 6.6 V8', 'Trans Am 7.5 V8', 'Trans Am SD-455 7.5 V8']
  if (y <= 1976) return ['Trans Am 6.6 V8', 'Trans Am 7.5 V8']                  // 455 dies after '76
  if (y <= 1978) return ['Trans Am 6.6 V8', 'Trans Am T/A 6.6 V8 (W72)', 'Trans Am 6.6 V8 (Olds 403)']
  if (y === 1979) return ['Trans Am 6.6 V8 (Olds 403)', 'Trans Am T/A 6.6 V8 (W72)', 'Trans Am 4.9 V8'] // leftover W72s, 4-speed only
  if (y === 1980) return ['Trans Am T/A 4.9 V8', 'Trans Am Turbo 4.9 V8', 'Trans Am 4.9 V8', 'Trans Am 5.0 V8'] // 5.0 = Chevy LG4, CA-only
  if (y === 1981) return ['Trans Am 4.9 V8', 'Trans Am Turbo 4.9 V8', 'Trans Am 5.0 V8'] // LG4 = the only 4-speed
  if (y === 1982) return ['Trans Am 5.0 V8', 'Trans Am Cross-Fire 5.0 V8']
  if (y === 1983) return ['Trans Am 5.0 V8', 'Trans Am Cross-Fire 5.0 V8', 'Trans Am H.O. 5.0 V8'] // L69 mid-year; Cross-Fire dies early '83
  if (y === 1984) return ['Trans Am 5.0 V8', 'Trans Am H.O. 5.0 V8']
  if (y <= 1986) return ['Trans Am 5.0 V8', 'Trans Am H.O. 5.0 V8', 'Trans Am TPI 5.0 V8'] // TPI arrives '85
  if (y === 1987) return ['Trans Am 5.0 V8', 'Trans Am TPI 5.0 V8', 'Trans Am GTA 5.7 V8'] // GTA launch
  if (y === 1988) return ['Trans Am 5.0 V8', 'Trans Am TPI 5.0 V8', 'Trans Am GTA 5.7 V8']
  if (y === 1989) return ['Trans Am 5.0 V8', 'Trans Am TPI 5.0 V8', 'Trans Am GTA 5.7 V8', 'Trans Am Turbo 3.8 V6'] // 20th Anniversary TTA
  return ['Trans Am TPI 5.0 V8', 'Trans Am GTA 5.7 V8'] // 1990-92
}
for (let y = 1969; y <= 1992; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('PONTIAC')) brandsByManufacturerAndYear['GM'][y].push('PONTIAC')
  modelsByBrandAndYear['PONTIAC'][y] = modelsByBrandAndYear['PONTIAC'][y] || []
  if (!modelsByBrandAndYear['PONTIAC'][y].includes('FIREBIRD')) modelsByBrandAndYear['PONTIAC'][y].push('FIREBIRD')
  versionsByModelAndYear['FIREBIRD'][y] = [...(versionsByModelAndYear['FIREBIRD'][y] || []), ...transAmVersionsByYear(y)]
  for (const v of transAmVersionsByYear(y)) specialEditions[`${y}-FIREBIRD-${v}`] = ['None']
}
// Black-gold Bandits, anniversaries and pace cars — per year and per engine, as the
// registries document their availability.
specialEditions['1976-FIREBIRD-Trans Am 6.6 V8'] = ['None', '50th Anniversary LE (Y82)']
specialEditions['1976-FIREBIRD-Trans Am 7.5 V8'] = ['None', '50th Anniversary LE (Y82)']
for (const v of ['Trans Am 6.6 V8', 'Trans Am T/A 6.6 V8 (W72)', 'Trans Am 6.6 V8 (Olds 403)']) {
  specialEditions[`1977-FIREBIRD-${v}`] = ['None', 'Special Edition Bandit (Y81/Y82)']
  specialEditions[`1978-FIREBIRD-${v}`] = ['None', 'Special Edition Bandit (Y82/Y84)', 'Gold Special Edition (Y88)']
}
specialEditions['1979-FIREBIRD-Trans Am 6.6 V8 (Olds 403)'] = ['None', 'Special Edition Bandit (Y84)', '10th Anniversary (Y89)']
specialEditions['1979-FIREBIRD-Trans Am T/A 6.6 V8 (W72)'] = ['None', 'Special Edition Bandit (Y84)', '10th Anniversary (Y89)']
specialEditions['1979-FIREBIRD-Trans Am 4.9 V8'] = ['None', 'Special Edition Bandit (Y84)']
specialEditions['1980-FIREBIRD-Trans Am T/A 4.9 V8'] = ['None', 'Special Edition Bandit (Y84)']
specialEditions['1980-FIREBIRD-Trans Am Turbo 4.9 V8'] = ['None', 'Special Edition Bandit (Y84)', 'Indy 500 Pace Car']
specialEditions['1981-FIREBIRD-Trans Am 4.9 V8'] = ['None', 'Special Edition Bandit (Y84)']
specialEditions['1981-FIREBIRD-Trans Am Turbo 4.9 V8'] = ['None', 'Special Edition Bandit (Y84)', 'Daytona 500 Pace Car (Y85)']
specialEditions['1982-FIREBIRD-Trans Am 5.0 V8'] = ['None', 'Recaro Edition']
specialEditions['1982-FIREBIRD-Trans Am Cross-Fire 5.0 V8'] = ['None', 'Recaro Edition']
specialEditions['1983-FIREBIRD-Trans Am 5.0 V8'] = ['None', 'Recaro Edition', 'Daytona 500 25th Anniversary Pace Car']
specialEditions['1983-FIREBIRD-Trans Am Cross-Fire 5.0 V8'] = ['None', 'Recaro Edition', 'Daytona 500 25th Anniversary Pace Car']
specialEditions['1983-FIREBIRD-Trans Am H.O. 5.0 V8'] = ['None', 'Recaro Edition']
specialEditions['1984-FIREBIRD-Trans Am 5.0 V8'] = ['None', 'Recaro Edition']
specialEditions['1984-FIREBIRD-Trans Am H.O. 5.0 V8'] = ['None', 'Recaro Edition', '15th Anniversary']
// GTA Notchback (1988): é CARROCERIA — rides.body_style 'Notchback' desde 14/set/2026.
// Every one of the 1,555 Turbo Trans Ams WAS the 20th Anniversary Indy Pace Car.
specialEditions['1989-FIREBIRD-Trans Am Turbo 3.8 V6'] = ['20th Anniversary Pace Car']
years.sort((a, b) => a - b)

// ── Chrysler 300C — V8 only, LX (2005–2010) & LD (2011–2023) ────────────────────
// LX: 300C 5.7 HEMI todos os anos + SRT8 6.1 (2005–2010). LD: 5.7 até 2023,
// SRT8 6.4 (2012–2014) e o 392 Final Edition fechando a linha em 2023. Paletas
// por geração — best-effort, confirmar se precisar. John Varvatos vive em
// specialEditions (regra das edições especiais).
const c300LXColors = ['Bright Silver Metallic', 'Brilliant Black Crystal Pearl', 'Cool Vanilla', 'Inferno Red Crystal Pearl', 'Magnesium Pearl', 'Midnight Blue Pearl', 'Stone White', 'Steel Blue Metallic', 'Deep Water Blue Pearl', 'Dark Titanium Metallic']
const c300LDColors = ['Bright White', 'Gloss Black', 'Billet Silver Metallic', 'Granite Crystal Metallic', 'Maximum Steel Metallic', 'Velvet Red Pearl', 'Ocean Blue Metallic', 'Ceramic Grey', 'Amethyst Pearl', 'Redline Red']
const c300ColorsByYear = (y: number): string[] => (y <= 2010 ? c300LXColors : c300LDColors)
const c300Versions = (y: number): string[] => {
  const v = ['5.7 V8']
  if (y >= 2005 && y <= 2010) v.push('SRT8 6.1 V8')
  if (y >= 2012 && y <= 2014) v.push('SRT8 6.4 V8')
  if (y === 2023) v.push('392 6.4 V8 (Final Edition)')
  return v
}
for (let y = 2005; y <= 2023; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MOPAR')) manufacturersByYear[y].push('MOPAR')
  brandsByManufacturerAndYear['MOPAR'] = brandsByManufacturerAndYear['MOPAR'] || {}
  brandsByManufacturerAndYear['MOPAR'][y] = brandsByManufacturerAndYear['MOPAR'][y] || []
  if (!brandsByManufacturerAndYear['MOPAR'][y].includes('CHRYSLER')) brandsByManufacturerAndYear['MOPAR'][y].push('CHRYSLER')
  modelsByBrandAndYear['CHRYSLER'] = modelsByBrandAndYear['CHRYSLER'] || {}
  modelsByBrandAndYear['CHRYSLER'][y] = modelsByBrandAndYear['CHRYSLER'][y] || []
  if (!modelsByBrandAndYear['CHRYSLER'][y].includes('300C')) modelsByBrandAndYear['CHRYSLER'][y].push('300C')
  versionsByModelAndYear['300C'] = versionsByModelAndYear['300C'] || {}
  versionsByModelAndYear['300C'][y] = [...(versionsByModelAndYear['300C'][y] || []), ...c300Versions(y)]
  specialEditions[`${y}-300C-5.7 V8`] = (y === 2013 || y === 2014) ? ['None', 'John Varvatos Limited Edition'] : ['None']
}
years.sort((a, b) => a - b)

// ── Ford Mustang S197 V8, the naturally aspirated range (2005–2014) ─────────────
// The GT500 block below covers the supercharged Shelbys; this covers every OTHER
// V8 S197 sold:
//   GT           4.6L Modular (2005–2010) then 5.0L Coyote (2011–2014)
//   Shelby GT    4.6L, built by Shelby American (2007–2008)
//   Boss 302     5.0L "Roadrunner" (2012–2013)
// V6 cars are deliberately left out — this shop only takes V8s.
// Special editions ride on their base trim, never as their own version: California
// Special and Bullitt on the GT, Laguna Seca on the Boss, GT-H on the Shelby GT.
// Runs BEFORE the GT500 block so the GT (the volume car) heads the dropdown.
// Colours come from mustangColorsByYear.
const s197V8Versions = (y: number): string[] => {
  const v: string[] = []
  if (y >= 2005 && y <= 2010) v.push('GT 4.6')
  if (y >= 2011 && y <= 2014) v.push('GT 5.0')
  if (y >= 2007 && y <= 2008) v.push('Shelby GT 4.6')
  if (y >= 2012 && y <= 2013) v.push('Boss 302 5.0')
  return v
}
for (let y = 2005; y <= 2014; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('FORD')) manufacturersByYear[y].push('FORD')
  brandsByManufacturerAndYear['FORD'] = brandsByManufacturerAndYear['FORD'] || {}
  brandsByManufacturerAndYear['FORD'][y] = brandsByManufacturerAndYear['FORD'][y] || []
  if (!brandsByManufacturerAndYear['FORD'][y].includes('FORD')) brandsByManufacturerAndYear['FORD'][y].push('FORD')
  modelsByBrandAndYear['FORD'] = modelsByBrandAndYear['FORD'] || {}
  modelsByBrandAndYear['FORD'][y] = modelsByBrandAndYear['FORD'][y] || []
  if (!modelsByBrandAndYear['FORD'][y].includes('MUSTANG')) modelsByBrandAndYear['FORD'][y].push('MUSTANG')
  versionsByModelAndYear['MUSTANG'] = versionsByModelAndYear['MUSTANG'] || {}
  const s197Existing = versionsByModelAndYear['MUSTANG'][y] || []
  versionsByModelAndYear['MUSTANG'][y] = [
    ...s197Existing,
    ...s197V8Versions(y).filter((v) => !s197Existing.includes(v)),
  ]
}
years.sort((a, b) => a - b)
Object.assign(specialEditions, {
  '2007-MUSTANG-GT 4.6': ['None', 'California Special'],
  '2008-MUSTANG-GT 4.6': ['None', 'California Special', 'Bullitt'],
  '2009-MUSTANG-GT 4.6': ['None', 'California Special', 'Bullitt'],
  '2011-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2012-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2013-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2014-MUSTANG-GT 5.0': ['None', 'California Special'],
  '2007-MUSTANG-Shelby GT 4.6': ['None', 'GT-H (Hertz)'],
  '2008-MUSTANG-Shelby GT 4.6': ['None', 'GT-H (Hertz)'],
  '2012-MUSTANG-Boss 302 5.0': ['None', 'Laguna Seca'],
  '2013-MUSTANG-Boss 302 5.0': ['None', 'Laguna Seca'],
})

// ── Mustang Shelby GT500, S197 generation (2007–2014) ───────────────────────────
// Trim = supercharged engine package. 2007–2012 used the 5.4L SC; 2013–2014 the
// 5.8L SC (662 hp). The GT500KR "King of the Road" (2008–2009) is a special
// edition on the 5.4 SC trim. Colours come from mustangColorsByYear.
const s197Gt500Versions = (y: number): string[] => {
  return y >= 2013 ? ['Shelby GT500 5.8 SC'] : ['Shelby GT500 5.4 SC']
}
for (let y = 2007; y <= 2014; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('FORD')) manufacturersByYear[y].push('FORD')
  brandsByManufacturerAndYear['FORD'] = brandsByManufacturerAndYear['FORD'] || {}
  brandsByManufacturerAndYear['FORD'][y] = brandsByManufacturerAndYear['FORD'][y] || []
  if (!brandsByManufacturerAndYear['FORD'][y].includes('FORD')) brandsByManufacturerAndYear['FORD'][y].push('FORD')
  modelsByBrandAndYear['FORD'] = modelsByBrandAndYear['FORD'] || {}
  modelsByBrandAndYear['FORD'][y] = modelsByBrandAndYear['FORD'][y] || []
  if (!modelsByBrandAndYear['FORD'][y].includes('MUSTANG')) modelsByBrandAndYear['FORD'][y].push('MUSTANG')
  versionsByModelAndYear['MUSTANG'] = versionsByModelAndYear['MUSTANG'] || {}
  versionsByModelAndYear['MUSTANG'][y] = [...(versionsByModelAndYear['MUSTANG'][y] || []), ...s197Gt500Versions(y)]
}
years.sort((a, b) => a - b)
Object.assign(specialEditions, {
  '2008-MUSTANG-Shelby GT500 5.4 SC': ['None', 'GT500KR'],
  '2009-MUSTANG-Shelby GT500 5.4 SC': ['None', 'GT500KR'],
})

// ── Ford SVT F-150 Lightning, 2nd gen (1999–2004) ───────────────────────────────
// The supercharged sport truck: 5.4L Triton V8 with an Eaton blower (360 hp 1999–2000,
// 380 hp 2001–2004). One performance trim, under FORD -> F150 for its run.
const svtLightningColors = ['Black', 'Oxford White', 'Bright Red', 'Silver Metallic', 'Dark Shadow Grey Metallic', 'Sonic Blue Metallic', 'True Blue Metallic']
for (let y = 1999; y <= 2004; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('FORD')) manufacturersByYear[y].push('FORD')
  brandsByManufacturerAndYear['FORD'] = brandsByManufacturerAndYear['FORD'] || {}
  brandsByManufacturerAndYear['FORD'][y] = brandsByManufacturerAndYear['FORD'][y] || []
  if (!brandsByManufacturerAndYear['FORD'][y].includes('FORD')) brandsByManufacturerAndYear['FORD'][y].push('FORD')
  modelsByBrandAndYear['FORD'] = modelsByBrandAndYear['FORD'] || {}
  modelsByBrandAndYear['FORD'][y] = modelsByBrandAndYear['FORD'][y] || []
  if (!modelsByBrandAndYear['FORD'][y].includes('F150')) modelsByBrandAndYear['FORD'][y].push('F150')
  versionsByModelAndYear['F150'] = versionsByModelAndYear['F150'] || {}
  versionsByModelAndYear['F150'][y] = ['SVT Lightning 5.4 V8 SC']
}
years.sort((a, b) => a - b)

// ── Cadillac CTS-V, 2nd Gen (2009–2015) ─────────────────────────────────────────
// One trim — the LSA 6.2 supercharged V8 (556 hp). Sedan 2009–2015; Coupe 2011–2015;
// Wagon 2011–2014. As carrocerias moravam em specialEditions ('None' = sedã); desde
// 14/set/2026 moram em rides.body_style (seção CARROCERIA) e o CTS-V não tem edição.
const ctsV2Colors = ['Black Raven', 'Radiant Silver Metallic', 'Thunder Gray ChromaFlair', 'Crystal Red Tintcoat', 'White Diamond Tricoat', 'Black Diamond Tricoat', 'Mocha Steel Metallic', 'Opulent Blue Metallic', 'Phantom Gray Metallic']
for (let y = 2009; y <= 2015; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CADILLAC')) brandsByManufacturerAndYear['GM'][y].push('CADILLAC')
  modelsByBrandAndYear['CADILLAC'] = modelsByBrandAndYear['CADILLAC'] || {}
  modelsByBrandAndYear['CADILLAC'][y] = ['CTS-V']
  versionsByModelAndYear['CTS-V'] = versionsByModelAndYear['CTS-V'] || {}
  versionsByModelAndYear['CTS-V'][y] = ['CTS-V 6.2 V8 SC']
}
years.sort((a, b) => a - b)

// ── Cadillac Escalade-V (2023+) ─────────────────────────────────────────────────
// One trim — the 6.2L supercharged V8 (682 hp). The ESV long wheelbase lives in
// specialEditions per the special-editions rule ('None' = standard wheelbase). The
// Escalade-V launched for 2023; the Escalade-V ESV joined for 2024.
const escaladeVColors = ['Black Raven', 'Crystal White Tricoat', 'Dark Moon Blue Metallic', 'Argent Silver Metallic', 'Midnight Steel Metallic', 'Garnet Metallic', 'Electric Blue', 'Sandstone Metallic']
for (let y = 2023; y <= 2026; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CADILLAC')) brandsByManufacturerAndYear['GM'][y].push('CADILLAC')
  modelsByBrandAndYear['CADILLAC'] = modelsByBrandAndYear['CADILLAC'] || {}
  modelsByBrandAndYear['CADILLAC'][y] = modelsByBrandAndYear['CADILLAC'][y] || []
  if (!modelsByBrandAndYear['CADILLAC'][y].includes('ESCALADE-V')) modelsByBrandAndYear['CADILLAC'][y].push('ESCALADE-V')
  versionsByModelAndYear['ESCALADE-V'] = versionsByModelAndYear['ESCALADE-V'] || {}
  versionsByModelAndYear['ESCALADE-V'][y] = ['6.2 V8 SC']
}
years.sort((a, b) => a - b)
Object.assign(specialEditions, {
  '2024-ESCALADE-V-6.2 V8 SC': ['None', 'ESV'],
  '2025-ESCALADE-V-6.2 V8 SC': ['None', 'ESV'],
  '2026-ESCALADE-V-6.2 V8 SC': ['None', 'ESV'],
})

// ── Cadillac Escalade — todas as gerações (1999–2027) ──────────────────────────
// Márcio, 25/set/2026 (via Parts Chasing 2): «create all Escalades in the apps».
// Até aqui o catálogo só tinha o ESCALADE-V (2023+, bloco acima). Este bloco cobre
// o Escalade regular, geração a geração. Convenções da casa, iguais ao resto do arquivo:
//   · VERSÃO = acabamento + motor («Platinum 6.2 V8»); sem acabamento, só o motor.
//   · ESV (entre-eixos longo) e EXT (caçamba) são EDIÇÃO ESPECIAL do ESCALADE, não modelo
//     próprio — exatamente como o Escalade-V ESV já está (lei das edições especiais).
//     Platinum também é edição quando era pacote sobre a linha (GMT800/GMT900); vira
//     acabamento com nome próprio a partir de 2015, quando a Cadillac passou a vender assim.
//   · Não existe MY 2001: a GMT800 estreou como 2002.
//   · O Hybrid (2009–2013) leva o 6.0 próprio; o EXT acabou em 2013; o diesel 3.0 vai de
//     2021 a 2024. O ESCALADE-V continua modelo à parte.
// Cores: paleta principal de fábrica de cada geração — código de tinta que faltar entra aqui.
const escaladeGmt400Colors = ['Sable Black', 'White Diamond', 'Light Pewter Metallic', 'Sandalwood Metallic', 'Dark Bronzemist Metallic']
const escaladeGmt800Colors = ['Sable Black', 'White Diamond', 'Quicksilver', 'Light Platinum', 'Sandstone', 'Blue Chip', 'Cashmere']
const escaladeGmt900Colors = ['Black Raven', 'White Diamond Tricoat', 'Radiant Silver Metallic', 'Gold Mist Metallic', 'Quicksilver Metallic', 'Infrared', 'Cocoa Metallic', 'Galaxy Gray Metallic', 'Sapphire Blue Metallic', 'Crystal Red Tintcoat']
const escaladeK2xlColors = ['Black Raven', 'Crystal White Tricoat', 'Radiant Silver Metallic', 'Silver Coast Metallic', 'Dark Granite Metallic', 'Red Passion Tintcoat', 'Dark Adriatic Blue Metallic', 'Bronze Dune Metallic', 'Satin Steel Metallic', 'Shadow Metallic']
const escaladeT1xxColors = ['Black Raven', 'Crystal White Tricoat', 'Satin Steel Metallic', 'Dark Moon Blue Metallic', 'Galactic Gray Metallic', 'Mahogany Metallic', 'Infrared Tintcoat', 'Radiant Silver Metallic', 'Latte Metallic', 'Midnight Steel Metallic', 'Argent Silver Metallic', 'Garnet Metallic']
function escaladeColorsFor(year: number): string[] {
  if (year >= 2021) return escaladeT1xxColors
  if (year >= 2015) return escaladeK2xlColors
  if (year >= 2007) return escaladeGmt900Colors
  if (year >= 2002) return escaladeGmt800Colors
  return escaladeGmt400Colors
}
// Versões por ano-modelo, geração a geração.
function escaladeVersionsFor(y: number): string[] {
  if (y >= 2021) {
    const v6 = ['Luxury 6.2 V8', 'Premium Luxury 6.2 V8', 'Sport 6.2 V8', 'Premium Luxury Platinum 6.2 V8', 'Sport Platinum 6.2 V8']
    const d3 = y <= 2024 ? ['Luxury 3.0 Diesel', 'Premium Luxury 3.0 Diesel', 'Sport 3.0 Diesel', 'Premium Luxury Platinum 3.0 Diesel', 'Sport Platinum 3.0 Diesel'] : []
    return [...v6, ...d3]
  }
  if (y >= 2017) return ['6.2 V8', 'Luxury 6.2 V8', 'Premium Luxury 6.2 V8', 'Platinum 6.2 V8']
  if (y >= 2015) return ['6.2 V8', 'Luxury 6.2 V8', 'Premium 6.2 V8', 'Platinum 6.2 V8']
  if (y >= 2007) return y >= 2009 && y <= 2013 ? ['6.2 V8', 'Hybrid 6.0 V8'] : ['6.2 V8']
  if (y >= 2002) return ['5.3 V8', '6.0 V8']
  return ['5.7 V8']
}
// Edições por versão e ano. ESV/EXT/Platinum só onde existiram de fato.
function escaladeEditionsFor(y: number, version: string): string[] {
  if (y >= 2015) {
    const sport = y >= 2019 && y <= 2020 && (version.startsWith('Luxury') || version.startsWith('Premium Luxury')) ? ['Sport'] : []
    return ['None', 'ESV', ...sport]
  }
  if (y >= 2007) {
    if (version.startsWith('Hybrid')) return ['None', 'Platinum']
    return ['None', 'ESV', ...(y <= 2013 ? ['EXT'] : []), ...(y >= 2008 ? ['Platinum'] : [])]
  }
  if (y >= 2002) {
    if (version.startsWith('5.3')) return ['None']
    return ['None', ...(y >= 2003 ? ['ESV'] : []), 'EXT', ...(y >= 2004 ? ['Platinum'] : [])]
  }
  return ['None']
}
// 2027 entrou em 12/10/2026 (Parts Chasing 2: ride US.QT.027, Escalade 2027 6.2 L87) — mesma T1XX, sem diesel.
const escaladeYears = [1999, 2000, ...Array.from({ length: 26 }, (_, i) => 2002 + i)] // 2002–2027, sem 2001
for (const y of escaladeYears) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CADILLAC')) brandsByManufacturerAndYear['GM'][y].push('CADILLAC')
  modelsByBrandAndYear['CADILLAC'] = modelsByBrandAndYear['CADILLAC'] || {}
  modelsByBrandAndYear['CADILLAC'][y] = modelsByBrandAndYear['CADILLAC'][y] || []
  // ESCALADE entra ANTES do ESCALADE-V na lista do ano, que é a ordem natural do picker.
  if (!modelsByBrandAndYear['CADILLAC'][y].includes('ESCALADE')) modelsByBrandAndYear['CADILLAC'][y].unshift('ESCALADE')
  versionsByModelAndYear['ESCALADE'] = versionsByModelAndYear['ESCALADE'] || {}
  versionsByModelAndYear['ESCALADE'][y] = escaladeVersionsFor(y)
  for (const v of escaladeVersionsFor(y)) specialEditions[`${y}-ESCALADE-${v}`] = escaladeEditionsFor(y, v)
}
years.sort((a, b) => a - b)
// União de todas as versões, para o objeto plano `carData` lá embaixo.
const escaladeAllVersions = [...new Set(escaladeYears.flatMap(escaladeVersionsFor))]

// ── RAM 1500, 5th gen "DT" — the V8 range (2019–2024 + 2026) ───────────────────
// Every trim here is the 5.7L HEMI (395 hp, eTorque optional), named with the
// engine like the rest of the file. The TRX (6.2L supercharged, 702 hp) is already
// declared for 2021–2024 and is left alone — this block only appends what is
// missing, so the TRX keeps heading the list on those years.
//
// 2025 is DELIBERATELY ABSENT: that year Ram dropped the V8 altogether for the
// Hurricane inline-six and the TRX gave way to the RHO, so there is no V8 DT to
// register. The HEMI returns for 2026, hence the gap in the middle.
//
// Lone Star is the Texas name for Big Horn, not a separate trim, so it is not
// listed. Warlock, Backcountry, Built to Serve and G/T are appearance packages ON
// a trim, so they live in specialEditions — never as versions of their own.
const ramDtColors = ['Bright White', 'Diamond Black Crystal', 'Billet Silver Metallic', 'Granite Crystal Metallic', 'Flame Red', 'Delmonico Red Pearl', 'Patriot Blue Pearl', 'Hydro Blue Pearl', 'Maximum Steel Metallic', 'Ivory White Tri-Coat', 'Ceramic Grey']
const ramDtV8Versions = ['Tradesman 5.7', 'Big Horn 5.7', 'Rebel 5.7', 'Laramie 5.7', 'Longhorn 5.7', 'Limited 5.7']
for (const y of [2019, 2020, 2021, 2022, 2023, 2024, 2026]) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MOPAR')) manufacturersByYear[y].push('MOPAR')
  brandsByManufacturerAndYear['MOPAR'] = brandsByManufacturerAndYear['MOPAR'] || {}
  brandsByManufacturerAndYear['MOPAR'][y] = brandsByManufacturerAndYear['MOPAR'][y] || []
  if (!brandsByManufacturerAndYear['MOPAR'][y].includes('RAM')) brandsByManufacturerAndYear['MOPAR'][y].push('RAM')
  modelsByBrandAndYear['RAM'] = modelsByBrandAndYear['RAM'] || {}
  modelsByBrandAndYear['RAM'][y] = modelsByBrandAndYear['RAM'][y] || []
  if (!modelsByBrandAndYear['RAM'][y].includes('1500')) modelsByBrandAndYear['RAM'][y].push('1500')
  versionsByModelAndYear['1500'] = versionsByModelAndYear['1500'] || {}
  const dtExisting = versionsByModelAndYear['1500'][y] || []
  versionsByModelAndYear['1500'][y] = [
    ...dtExisting,
    ...ramDtV8Versions.filter((v) => !dtExisting.includes(v)),
  ]
}
years.sort((a, b) => a - b)
Object.assign(specialEditions, {
  '2019-1500-Big Horn 5.7': ['None', 'Warlock'],
  '2020-1500-Big Horn 5.7': ['None', 'Warlock', 'Built to Serve'],
  '2021-1500-Big Horn 5.7': ['None', 'Warlock', 'Built to Serve'],
  '2022-1500-Big Horn 5.7': ['None', 'Warlock', 'Built to Serve', 'Backcountry'],
  '2023-1500-Big Horn 5.7': ['None', 'Warlock', 'Backcountry'],
  '2021-1500-Rebel 5.7': ['None', 'Built to Serve'],
  '2022-1500-Rebel 5.7': ['None', 'Built to Serve', 'G/T'],
  '2023-1500-Rebel 5.7': ['None', 'G/T'],
  '2024-1500-Rebel 5.7': ['None', 'G/T'],
  '2022-1500-Laramie 5.7': ['None', 'G/T'],
  '2023-1500-Laramie 5.7': ['None', 'G/T'],
  '2024-1500-Laramie 5.7': ['None', 'G/T'],
  '2021-1500-Longhorn 5.7': ['None', '10th Anniversary'],
})

// ── Chevrolet Avalanche, 2nd Gen (GMT900, 2007–2013) ────────────────────────────
// One engine across the whole generation — the 5.3L Vortec V8 (320 hp); the 2500/8.1L
// died with Gen1. Trims: LS / LT / LTZ (2007's 1LT/2LT/3LT collapse into LT). The Z71
// off-road package (LT/LTZ) and the 2013 Black Diamond send-off edition live in
// specialEditions per the special-editions rule.
const avalancheGen2Colors = ['Black', 'Summit White', 'Victory Red', 'Sheer Silver Metallic', 'Silver Ice Metallic', 'Graystone Metallic', 'Taupe Gray Metallic', 'Blue Granite Metallic', 'Imperial Blue Metallic', 'Bermuda Blue Metallic', 'Dark Cherry Metallic', 'Deep Ruby Metallic', 'Crystal Red Tintcoat', 'Gold Mist Metallic', 'Mocha Steel Metallic', 'White Diamond Tricoat', 'Fairway Metallic']
for (let y = 2007; y <= 2013; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CHEVROLET')) brandsByManufacturerAndYear['GM'][y].push('CHEVROLET')
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = modelsByBrandAndYear['CHEVROLET'][y] || []
  if (!modelsByBrandAndYear['CHEVROLET'][y].includes('AVALANCHE')) modelsByBrandAndYear['CHEVROLET'][y].push('AVALANCHE')
  modelsByBrandAndYear['CHEVROLET'][y].sort()
  versionsByModelAndYear['AVALANCHE'] = versionsByModelAndYear['AVALANCHE'] || {}
  versionsByModelAndYear['AVALANCHE'][y] = ['LS 5.3 V8', 'LT 5.3 V8', 'LTZ 5.3 V8']
}
years.sort((a, b) => a - b)
for (let y = 2007; y <= 2013; y++) {
  Object.assign(specialEditions, {
    [`${y}-AVALANCHE-LT 5.3 V8`]: y === 2013 ? ['None', 'Z71', 'Black Diamond'] : ['None', 'Z71'],
    [`${y}-AVALANCHE-LTZ 5.3 V8`]: y === 2013 ? ['None', 'Z71', 'Black Diamond'] : ['None', 'Z71'],
    ...(y === 2013 ? { [`${y}-AVALANCHE-LS 5.3 V8`]: ['None', 'Black Diamond'] } : {}),
  })
}

// ── Mitsubishi Eclipse Turbo, 2nd Gen (2G, 1995–1999) ───────────────────────────
// TURBO models only — the 4G63T 2.0L turbo: GS-T (FWD, 210 hp) and GSX (AWD).
// The Spyder GS-T convertible (1996+) is a BODY STYLE — rides.body_style 'Spyder' since
// 14/set/2026 (seção CARROCERIA), no longer a special edition; the GSX never got a Spyder.
const eclipse2gColors = ['Kalapana Black', 'Northstar White', 'Saronno Red', 'Caracas Red', 'Cayenne Red Pearl', 'Monarch Green Pearl', 'Polynesian Green Pearl', 'Magnetic Blue Pearl', 'Titanium Pearl', 'Minden Silver Pearl']
for (let y = 1995; y <= 1999; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MITSUBISHI')) manufacturersByYear[y].push('MITSUBISHI')
  brandsByManufacturerAndYear['MITSUBISHI'] = brandsByManufacturerAndYear['MITSUBISHI'] || {}
  brandsByManufacturerAndYear['MITSUBISHI'][y] = brandsByManufacturerAndYear['MITSUBISHI'][y] || []
  if (!brandsByManufacturerAndYear['MITSUBISHI'][y].includes('MITSUBISHI')) brandsByManufacturerAndYear['MITSUBISHI'][y].push('MITSUBISHI')
  modelsByBrandAndYear['MITSUBISHI'] = modelsByBrandAndYear['MITSUBISHI'] || {}
  modelsByBrandAndYear['MITSUBISHI'][y] = modelsByBrandAndYear['MITSUBISHI'][y] || []
  if (!modelsByBrandAndYear['MITSUBISHI'][y].includes('ECLIPSE')) modelsByBrandAndYear['MITSUBISHI'][y].push('ECLIPSE')
  versionsByModelAndYear['ECLIPSE'] = versionsByModelAndYear['ECLIPSE'] || {}
  versionsByModelAndYear['ECLIPSE'][y] = ['GS-T 2.0 Turbo', 'GSX 2.0 Turbo AWD']
}
years.sort((a, b) => a - b)

// ── Jeep Grand Cherokee — Hemi (WK 2005–2010 + WK2 2011–2021) ────────────────────
// Hemi-powered Grand Cherokees only. Trims = the engine/performance variants (per the
// special-editions rule): 5.7 V8 HEMI across both gens; SRT8 6.1 on the WK (2006–2010);
// the WK2 SRT badged "SRT8 6.4" for 2012–2013 then "SRT 6.4" from 2014; and the
// supercharged Trackhawk 6.2 SC from 2018. Jeep is a MOPAR (Stellantis) brand — appended
// to MOPAR alongside DODGE/RAM without clobbering those years.
const grandCherokeeColors = ['Bright White', 'Diamond Black Crystal Pearl', 'Billet Silver Metallic', 'Granite Crystal Metallic', 'Maximum Steel Metallic', 'Velvet Red Pearl', 'Redline 2 Coat Pearl', 'Sangria Metallic', 'True Blue Pearl', 'Slate Blue Pearl', 'Ivory Tri-Coat', 'Rhino', 'Mineral Gray Metallic']
const grandCherokeeHemiVersions = (y: number): string[] => {
  const v = ['5.7 V8 HEMI']                          // 5.7 HEMI — WK 2005+ and all of WK2
  if (y >= 2006 && y <= 2010) v.push('SRT8 6.1')     // WK SRT8 (6.1 HEMI)
  if (y >= 2012 && y <= 2013) v.push('SRT8 6.4')     // WK2 SRT8 (6.4 HEMI, badged "SRT8")
  if (y >= 2014) v.push('SRT 6.4')                   // WK2 SRT (6.4 HEMI, badge dropped the "8")
  if (y >= 2018) v.push('Trackhawk 6.2 SC')          // supercharged Trackhawk (6.2 HEMI SC)
  return v
}
for (let y = 2005; y <= 2021; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MOPAR')) manufacturersByYear[y].push('MOPAR')
  brandsByManufacturerAndYear['MOPAR'] = brandsByManufacturerAndYear['MOPAR'] || {}
  brandsByManufacturerAndYear['MOPAR'][y] = brandsByManufacturerAndYear['MOPAR'][y] || []
  if (!brandsByManufacturerAndYear['MOPAR'][y].includes('JEEP')) brandsByManufacturerAndYear['MOPAR'][y].push('JEEP')
  modelsByBrandAndYear['JEEP'] = modelsByBrandAndYear['JEEP'] || {}
  modelsByBrandAndYear['JEEP'][y] = modelsByBrandAndYear['JEEP'][y] || []
  if (!modelsByBrandAndYear['JEEP'][y].includes('GRAND CHEROKEE')) modelsByBrandAndYear['JEEP'][y].push('GRAND CHEROKEE')
  versionsByModelAndYear['GRAND CHEROKEE'] = versionsByModelAndYear['GRAND CHEROKEE'] || {}
  versionsByModelAndYear['GRAND CHEROKEE'][y] = grandCherokeeHemiVersions(y)
}
years.sort((a, b) => a - b)

// ── Jeep Grand Cherokee ZJ — 5.9 Limited (1998, 5.9L V8 Magnum) ──────────────────
// The hot-rod ZJ: 5.9L V8 Magnum (245 hp), sold only for 1998 as the "5.9 Limited" —
// the fastest production SUV of its day. Only the 5.9L variant is catalogued here.
const grandCherokeeZjColors = ['Stone White', 'Bright Platinum Metallic', 'Black', 'Flame Red', 'Deep Amethyst Pearl', 'Bright Jade Satin Glow', 'Emerald Green Pearl', 'Char Gold Satin Glow', 'Light Driftwood Satin Glow', 'Deep Slate Blue Pearl']
for (const y of [1998]) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MOPAR')) manufacturersByYear[y].push('MOPAR')
  brandsByManufacturerAndYear['MOPAR'] = brandsByManufacturerAndYear['MOPAR'] || {}
  brandsByManufacturerAndYear['MOPAR'][y] = brandsByManufacturerAndYear['MOPAR'][y] || []
  if (!brandsByManufacturerAndYear['MOPAR'][y].includes('JEEP')) brandsByManufacturerAndYear['MOPAR'][y].push('JEEP')
  modelsByBrandAndYear['JEEP'] = modelsByBrandAndYear['JEEP'] || {}
  modelsByBrandAndYear['JEEP'][y] = modelsByBrandAndYear['JEEP'][y] || []
  if (!modelsByBrandAndYear['JEEP'][y].includes('GRAND CHEROKEE')) modelsByBrandAndYear['JEEP'][y].push('GRAND CHEROKEE')
  versionsByModelAndYear['GRAND CHEROKEE'] = versionsByModelAndYear['GRAND CHEROKEE'] || {}
  versionsByModelAndYear['GRAND CHEROKEE'][y] = ['5.9 Limited V8']
}
years.sort((a, b) => a - b)

// ── Camaro 1st Gen (1967–1969) ──────────────────────────────────────────────────
// Trims = base engine packages (per the special-editions rule). Appearance and
// dealer-built cars (RS, Pace Car, Yenko, Baldwin-Motion, Berger, Dana, Nickey,
// JL8) live in specialEditions.
const camaroGen1ColorsByYear: Record<number, string[]> = {
  1967: ['Tuxedo Black', 'Ermine White', 'Nantucket Blue', 'Deepwater Blue', 'Marina Blue', 'Granada Gold', 'Mountain Green', 'Emerald Turquoise', 'Tahoe Turquoise', 'Royal Plum', 'Madeira Maroon', 'Bolero Red', 'Sierra Fawn', 'Capri Cream', 'Butternut Yellow'],
  1968: ['Tuxedo Black', 'Ermine White', 'Grotto Blue', 'Fathom Blue', 'Island Teal', 'Ash Gold', 'Grecian Green', 'Tripoli Turquoise', 'Teal Blue', 'Cordovan Maroon', 'Matador Red', 'Seafrost Green', 'Palomino Ivory', 'Sequoia Green', 'Le Mans Blue', 'Butternut Yellow', 'British Green', 'Rallye Green', 'Corvette Bronze'],
  1969: ['Tuxedo Black', 'Cortez Silver', 'Dover White', 'Dusk Blue', 'Garnet Red', 'Glacier Blue', 'Le Mans Blue', 'Azure Turquoise', 'Fathom Green', 'Frost Green', 'Burnished Brown', 'Champagne', 'Olympic Gold', 'Burgundy', 'Hugger Orange', 'Daytona Yellow', 'Rallye Green', 'Butternut Yellow'],
}
const camaroGen1Versions = (y: number): string[] => {
  const v = [
    'Base 4.1 I6',           // 250 ci I6 — volume base engine
    'Base 5.3 V8',           // 327 ci V8 — base V8
    'Z/28 4.9 V8',           // 302 ci high-rev small-block, Trans-Am homologation
    'SS 5.7 V8 (L48)',       // 350 ci SS — '67–'69
    'SS 6.5 V8 (L35)',       // 396 ci 325 hp
    'SS 6.5 V8 (L78)',       // 396 ci 375 hp solid-lifter
  ]
  if (y >= 1968) v.push('SS 6.5 V8 (L34)') // 396 350 hp — added 1968
  if (y === 1969) v.push('COPO 9561 7.0 V8 (L72)', 'COPO 9560 ZL1 7.0 V8') // 427 — 1969 only
  return v
}
for (let y = 1967; y <= 1969; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = ['CHEVROLET']
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = ['CAMARO']
  versionsByModelAndYear['CAMARO'] = versionsByModelAndYear['CAMARO'] || {}
  versionsByModelAndYear['CAMARO'][y] = camaroGen1Versions(y)
}
years.sort((a, b) => a - b)
// Appearance packages and dealer-modified specials — each on a base trim.
Object.assign(specialEditions, {
  // RS (Rally Sport) — hidden-headlight appearance package, ran '67–'69 on any trim.
  '1967-CAMARO-Base 5.3 V8':       ['None', 'RS'],
  '1967-CAMARO-Z/28 4.9 V8':       ['None', 'RS'],
  '1967-CAMARO-SS 5.7 V8 (L48)':   ['None', 'RS', 'Indy 500 Pace Car', 'Yenko Super Camaro', 'Dana 427', 'Nickey'],
  '1967-CAMARO-SS 6.5 V8 (L35)':   ['None', 'RS', 'Indy 500 Pace Car', 'Yenko Super Camaro', 'Dana 427', 'Nickey'],
  '1967-CAMARO-SS 6.5 V8 (L78)':   ['None', 'RS', 'Yenko Super Camaro', 'Dana 427', 'Nickey'],
  '1968-CAMARO-Base 5.3 V8':       ['None', 'RS'],
  '1968-CAMARO-Z/28 4.9 V8':       ['None', 'RS'],
  '1968-CAMARO-SS 5.7 V8 (L48)':   ['None', 'RS', 'Yenko Super Camaro', 'Baldwin-Motion SS-427', 'Dana 427', 'Nickey'],
  '1968-CAMARO-SS 6.5 V8 (L35)':   ['None', 'RS', 'Yenko Super Camaro', 'Baldwin-Motion SS-427', 'Dana 427', 'Nickey'],
  '1968-CAMARO-SS 6.5 V8 (L34)':   ['None', 'RS', 'Yenko Super Camaro', 'Baldwin-Motion SS-427'],
  '1968-CAMARO-SS 6.5 V8 (L78)':   ['None', 'RS', 'Yenko Super Camaro', 'Baldwin-Motion SS-427'],
  '1969-CAMARO-Base 5.3 V8':       ['None', 'RS'],
  '1969-CAMARO-Z/28 4.9 V8':       ['None', 'RS', 'JL8 4-Wheel Disc', 'Berger'],
  '1969-CAMARO-SS 5.7 V8 (L48)':   ['None', 'RS', 'Indy Pace Car (Z11)', 'Yenko/SC', 'Baldwin-Motion SS-427', 'Berger', 'Nickey'],
  '1969-CAMARO-SS 6.5 V8 (L35)':   ['None', 'RS', 'Indy Pace Car (Z11)', 'Yenko/SC', 'Baldwin-Motion SS-427', 'Berger', 'Nickey'],
  '1969-CAMARO-SS 6.5 V8 (L34)':   ['None', 'RS', 'Yenko/SC', 'Baldwin-Motion SS-427', 'Berger'],
  '1969-CAMARO-SS 6.5 V8 (L78)':   ['None', 'RS', 'Yenko/SC', 'Baldwin-Motion SS-427', 'Berger'],
  '1969-CAMARO-COPO 9561 7.0 V8 (L72)': ['None', 'Yenko/SC', 'Berger', 'Nickey'],
  '1969-CAMARO-COPO 9560 ZL1 7.0 V8':   ['None'],
})

// ── Corvette C3 (1968–1982) ─────────────────────────────────────────────────────
// Trims = each year's ENGINE / RPO option (per the special-editions rule); the 1978
// anniversary + pace car and the 1982 Collector Edition are specialEditions on the
// trim they were built from. 1968 closes the 327 era, 1969 brings the 350, 1970 the
// 454; big blocks end after 1974 and 1981–82 are single-engine years.
const c3CorvetteVersions = (y: number): string[] => {
  if (y === 1968) return ['Base 5.4 V8 (327)', 'L79 5.4 V8 (327)', 'L36 7.0 V8 (427)', 'L68 7.0 V8 (427)', 'L71 7.0 V8 (427)', 'L88 7.0 V8 (427)']
  if (y === 1969) return ['Base 5.7 V8 (350)', 'L46 5.7 V8 (350)', 'L36 7.0 V8 (427)', 'L68 7.0 V8 (427)', 'L71 7.0 V8 (427)', 'L88 7.0 V8 (427)', 'ZL1 7.0 V8 (427)']
  if (y === 1970) return ['Base 5.7 V8 (350)', 'L46 5.7 V8 (350)', 'LT-1 5.7 V8 (350)', 'LS5 7.4 V8 (454)']
  if (y === 1971) return ['Base 5.7 V8 (350)', 'LT-1 5.7 V8 (350)', 'LS5 7.4 V8 (454)', 'LS6 7.4 V8 (454)']
  if (y === 1972) return ['Base 5.7 V8 (350)', 'LT-1 5.7 V8 (350)', 'LS5 7.4 V8 (454)']
  if (y === 1973 || y === 1974) return ['Base 5.7 V8 (350)', 'L82 5.7 V8 (350)', 'LS4 7.4 V8 (454)']
  if (y >= 1975 && y <= 1979) return ['Base 5.7 V8 (350)', 'L82 5.7 V8 (350)']
  if (y === 1980) return ['Base 5.7 V8 (350)', 'L82 5.7 V8 (350)', 'LG4 5.0 V8 (305)']
  if (y === 1981) return ['L81 5.7 V8 (350)']
  return ['L83 5.7 V8 Cross-Fire (350)'] // 1982 — Cross-Fire Injection, the only engine
}
for (let y = 1968; y <= 1982; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  // MERGE, never overwrite: 1968–69 already carry the 1st-gen Camaro.
  brandsByManufacturerAndYear['GM'][y] = [...new Set([...(brandsByManufacturerAndYear['GM'][y] || []), 'CHEVROLET'])]
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = [...new Set([...(modelsByBrandAndYear['CHEVROLET'][y] || []), 'CORVETTE'])]
  versionsByModelAndYear['CORVETTE'] = versionsByModelAndYear['CORVETTE'] || {}
  versionsByModelAndYear['CORVETTE'][y] = c3CorvetteVersions(y)
}
years.sort((a, b) => a - b)
// C3 special editions — each on the trim it was built from.
Object.assign(specialEditions, {
  '1978-CORVETTE-Base 5.7 V8 (350)': ['None', '25th Anniversary', 'Indy 500 Pace Car'],
  '1978-CORVETTE-L82 5.7 V8 (350)': ['None', '25th Anniversary', 'Indy 500 Pace Car'],
  '1982-CORVETTE-L83 5.7 V8 Cross-Fire (350)': ['None', 'Collector Edition'],
})

// ── Corvette C5 (1997–2004) ─────────────────────────────────────────────────────
// Dois trims, os dois "5.7" como no C4: Base = LS1 (todos os anos) e Z06 = LS6
// (2001–2004). A CARROCERIA não é trim nem edição — mora no campo body_style (ver
// bodyStylesFor, na seção CARROCERIA): 1997 só cupê; 1998 cupê e conversível; 1999–2000
// cupê, conversível e o Hardtop (FRC, só manual); 2001–2004 cupê e conversível no Base;
// o Z06 só existiu Hardtop.
// As três edições da geração vivem em specialEditions do trim em que foram feitas, sem
// carroceria no nome (conferido em vettefacts.com, corvsport.com, 14/set/2026):
//   1998  Indy 500 Pace Car (RPO Z4Z) — só conversível, 1.163 feitos, Radar Blue com
//         rodas amarelas; automático ou manual.
//   2003  50th Anniversary (RPO 1SC) — cupê e conversível (4.085 + 7.547 = 11.632),
//         Anniversary Red; NÃO existiu no Z06.
//   2004  Commemorative Edition — cupê (2.215), conversível (2.659) e Z06 (2.025),
//         Le Mans Blue (6.899 = a soma exata dos três).
// ANEXA em vez de atribuir: 1997–2002 já carregam o Camaro/Firebird de 4ª geração, e a
// faixa toda o Defender, o Eclipse, a Lightning e a Grand Cherokee ZJ nos mapas por ano.
const c5CorvetteVersions = (y: number): string[] => (y >= 2001 ? ['Base 5.7', 'Z06 5.7'] : ['Base 5.7'])
for (let y = 1997; y <= 2004; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CHEVROLET')) brandsByManufacturerAndYear['GM'][y].push('CHEVROLET')
  modelsByBrandAndYear['CHEVROLET'][y] = modelsByBrandAndYear['CHEVROLET'][y] || []
  if (!modelsByBrandAndYear['CHEVROLET'][y].includes('CORVETTE')) modelsByBrandAndYear['CHEVROLET'][y].push('CORVETTE')
  const c5Existing = versionsByModelAndYear['CORVETTE'][y] || []
  versionsByModelAndYear['CORVETTE'][y] = [...c5Existing, ...c5CorvetteVersions(y).filter((v) => !c5Existing.includes(v))]
}
years.sort((a, b) => a - b)
Object.assign(specialEditions, {
  '1998-CORVETTE-Base 5.7': ['None', 'Indy 500 Pace Car'],
  '2003-CORVETTE-Base 5.7': ['None', '50th Anniversary'],
  '2004-CORVETTE-Base 5.7': ['None', 'Commemorative Edition'],
  '2004-CORVETTE-Z06 5.7': ['None', 'Commemorative Edition'],
})

// ── Camaro 3rd Gen — Z28 / IROC-Z (1985–1992) ───────────────────────────────────
// The 3rd-gen performance Camaro. Trims by engine: Z28 5.0 V8 (305 — LB9 TPI; L69 HO
// in '85) and Z28 5.7 V8 (350 L98 TPI, automatic, '87+). The IROC-Z (1985–1990) and
// the 1LE track package live in specialEditions on those trims (per the special-
// editions rule). Per-year colors are a best-effort GM palette — confirm if needed.
const camaroGen3ColorsByYear: Record<number, string[]> = {
  1985: ['Bright Red', 'Black', 'White', 'Silver Metallic', 'Bright Blue Metallic', 'Light Blue Metallic', 'Doeskin Tan', 'Gold Metallic', 'Charcoal Metallic'],
  1986: ['Bright Red', 'Black', 'White', 'Silver Metallic', 'Bright Blue Metallic', 'Medium Gray Metallic', 'Yellow', 'Gold Metallic', 'Dark Red Metallic'],
  1987: ['Bright Red', 'Black', 'White', 'Silver Metallic', 'Medium Gray Metallic', 'Flame Red', 'Yellow', 'Medium Blue Metallic', 'Gold Metallic'],
  1988: ['Bright Red', 'Black', 'White', 'Silver Metallic', 'Medium Gray Metallic', 'Flame Red', 'Yellow', 'Medium Blue Metallic', 'Dark Red Metallic'],
  1989: ['Bright Red', 'Black', 'White', 'Medium Gray Metallic', 'Flame Red', 'Yellow', 'Medium Blue Metallic', 'Dark Red Metallic', 'Light Beige'],
  1990: ['Bright Red', 'Black', 'White', 'Medium Gray Metallic', 'Bright Blue Metallic', 'Quasar Blue', 'Dark Red Metallic', 'Light Beige'],
  1991: ['Bright Red', 'Black', 'White', 'Quasar Blue', 'Dark Blue Metallic', 'Dark Red Metallic', 'Bright Blue Metallic', 'Medium Gray Metallic'],
  1992: ['Bright Red', 'Black', 'White', 'Quasar Blue', 'Dark Blue Metallic', 'Dark Red Metallic', 'Bright Blue Metallic', 'Polo Green Metallic'],
}
const camaroGen3Z28Versions = (y: number): string[] => {
  const v = ['Z28 5.0 V8']            // 305 ci — LB9 TPI (L69 HO carbureted in 1985)
  if (y >= 1987) v.push('Z28 5.7 V8') // 350 ci L98 TPI — automatic only
  return v
}
for (let y = 1985; y <= 1992; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CHEVROLET')) brandsByManufacturerAndYear['GM'][y].push('CHEVROLET')
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = modelsByBrandAndYear['CHEVROLET'][y] || []
  if (!modelsByBrandAndYear['CHEVROLET'][y].includes('CAMARO')) modelsByBrandAndYear['CHEVROLET'][y].push('CAMARO')
  versionsByModelAndYear['CAMARO'] = versionsByModelAndYear['CAMARO'] || {}
  versionsByModelAndYear['CAMARO'][y] = [...(versionsByModelAndYear['CAMARO'][y] || []), ...camaroGen3Z28Versions(y)]
}
years.sort((a, b) => a - b)
// IROC-Z (option '85–'87, standalone '88–'90) + 1LE track pkg ('88+) + '92 Heritage.
Object.assign(specialEditions, {
  '1985-CAMARO-Z28 5.0 V8': ['None', 'IROC-Z'],
  '1986-CAMARO-Z28 5.0 V8': ['None', 'IROC-Z'],
  '1987-CAMARO-Z28 5.0 V8': ['None', 'IROC-Z'],
  '1987-CAMARO-Z28 5.7 V8': ['None', 'IROC-Z'],
  '1988-CAMARO-Z28 5.0 V8': ['None', 'IROC-Z', '1LE'],
  '1988-CAMARO-Z28 5.7 V8': ['None', 'IROC-Z', '1LE'],
  '1989-CAMARO-Z28 5.0 V8': ['None', 'IROC-Z', '1LE'],
  '1989-CAMARO-Z28 5.7 V8': ['None', 'IROC-Z', '1LE'],
  '1990-CAMARO-Z28 5.0 V8': ['None', 'IROC-Z', '1LE'],
  '1990-CAMARO-Z28 5.7 V8': ['None', 'IROC-Z', '1LE'],
  '1991-CAMARO-Z28 5.0 V8': ['None', '1LE'],
  '1991-CAMARO-Z28 5.7 V8': ['None', '1LE'],
  '1992-CAMARO-Z28 5.0 V8': ['None', '1LE', '25th Anniversary Heritage'],
  '1992-CAMARO-Z28 5.7 V8': ['None', '1LE', '25th Anniversary Heritage'],
})

// ── Dodge Magnum LX (modern, 2005–2008) — V8 trims only ──────────────────────────
// Same LX platform/era as the LX Charger. V8 trims: R/T 5.7 HEMI (2005–2008) and
// SRT8 6.1 HEMI (2006–2008). Paints mirror the LX Charger palette per year.
const magnumColorsByYear: Record<number, string[]> = {
  2005: ['Brilliant Black', 'Bright Silver', 'Silver Steel', 'Cool Vanilla', 'Stone White', 'Inferno Red', 'Midnight Blue', 'Magnesium', 'Linen Gold'],
  2006: ['Brilliant Black', 'Bright Silver', 'Silver Steel', 'Cool Vanilla', 'Stone White', 'Inferno Red', 'Midnight Blue', 'Magnesium'],
  2007: ['Brilliant Black', 'Bright Silver', 'Cool Vanilla', 'Stone White', 'Inferno Red', 'TorRed', 'Steel Blue', 'Detonator Yellow'],
  2008: ['Brilliant Black', 'Bright Silver', 'Stone White', 'Inferno Red', 'TorRed', 'Steel Blue', 'HEMI Orange', 'B5 Blue', 'Detonator Yellow', 'Sub Lime'],
}
for (let y = 2005; y <= 2008; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MOPAR')) manufacturersByYear[y].push('MOPAR')
  brandsByManufacturerAndYear['MOPAR'] = brandsByManufacturerAndYear['MOPAR'] || {}
  brandsByManufacturerAndYear['MOPAR'][y] = brandsByManufacturerAndYear['MOPAR'][y] || []
  if (!brandsByManufacturerAndYear['MOPAR'][y].includes('DODGE')) brandsByManufacturerAndYear['MOPAR'][y].push('DODGE')
  modelsByBrandAndYear['DODGE'] = modelsByBrandAndYear['DODGE'] || {}
  modelsByBrandAndYear['DODGE'][y] = modelsByBrandAndYear['DODGE'][y] || []
  if (!modelsByBrandAndYear['DODGE'][y].includes('MAGNUM')) modelsByBrandAndYear['DODGE'][y].push('MAGNUM')
  versionsByModelAndYear['MAGNUM'] = versionsByModelAndYear['MAGNUM'] || {}
  versionsByModelAndYear['MAGNUM'][y] = y >= 2006 ? ['R/T 5.7', 'SRT8 6.1'] : ['R/T 5.7']
}
years.sort((a, b) => a - b)

// ── Chevrolet Opala (GM do Brasil) — 1974 ───────────────────────────────────────
// Brazilian Chevrolet on the GM B/Opel-derived platform. 1974: 2.5 L4 (151) and
// 4.1 L6 (250); sedan 2/4-door + coupé (Caravan wagon arrives 1975). SS is the
// sporty six. Trim/engine matrix is best-effort — confirm Brazilian-market specs.
const opala1974Colors = ['Branco', 'Preto', 'Prata', 'Cinza', 'Vermelho', 'Azul', 'Verde', 'Bege', 'Dourado', 'Marrom', 'Amarelo']
{
  const y = 1974
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CHEVROLET')) brandsByManufacturerAndYear['GM'][y].push('CHEVROLET')
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = modelsByBrandAndYear['CHEVROLET'][y] || []
  if (!modelsByBrandAndYear['CHEVROLET'][y].includes('OPALA')) modelsByBrandAndYear['CHEVROLET'][y].push('OPALA')
  versionsByModelAndYear['OPALA'] = versionsByModelAndYear['OPALA'] || {}
  versionsByModelAndYear['OPALA'][y] = ['Standard 2.5 4cyl', 'Especial 2.5 4cyl', 'Luxo 2.5 4cyl', 'Luxo 4.1 6cyl', 'Gran Luxo 4.1 6cyl', 'SS 4.1 6cyl']
}
years.sort((a, b) => a - b)

// ── Chevrolet D20 Turbo — MWM turbodiesel (Brazil, 1995–1996) ────────────────────
// GM do Brasil's D20 pickup with the Maxion S4T Plus 4-cylinder turbodiesel. Only the
// turbodiesel variant is catalogued. Brazilian-market — confirm trim/engine specifics.
const d20Colors = ['Branco', 'Prata', 'Cinza', 'Preto', 'Vermelho', 'Azul', 'Verde', 'Bege', 'Champagne', 'Dourado']
for (let y = 1995; y <= 1996; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('GM')) manufacturersByYear[y].push('GM')
  brandsByManufacturerAndYear['GM'] = brandsByManufacturerAndYear['GM'] || {}
  brandsByManufacturerAndYear['GM'][y] = brandsByManufacturerAndYear['GM'][y] || []
  if (!brandsByManufacturerAndYear['GM'][y].includes('CHEVROLET')) brandsByManufacturerAndYear['GM'][y].push('CHEVROLET')
  modelsByBrandAndYear['CHEVROLET'] = modelsByBrandAndYear['CHEVROLET'] || {}
  modelsByBrandAndYear['CHEVROLET'][y] = modelsByBrandAndYear['CHEVROLET'][y] || []
  if (!modelsByBrandAndYear['CHEVROLET'][y].includes('D20')) modelsByBrandAndYear['CHEVROLET'][y].push('D20')
  versionsByModelAndYear['D20'] = versionsByModelAndYear['D20'] || {}
  versionsByModelAndYear['D20'][y] = ['Maxion S4T Plus 4cyl Turbo Diesel']
}
years.sort((a, b) => a - b)

// ── CARROCERIA (body style) — campo próprio do ride desde 14/set/2026 ────────────
// Márcio: «crie um campo novo pra body: Convertible, HardTop, etc., for the cars that
// have these options» e «prefiro o body separado». Carroceria NÃO é versão nem edição
// especial: vai para rides.body_style (MIGRATION_rides_body_style.sql).
// Chave = 'ANO-MODELO-versão', a mesma de specialEditions, porque a carroceria muda por
// versão (o Z06 C5 só existiu Hardtop; o Base do mesmo ano teve cupê e conversível).
//   sem chave     → o catálogo não sabe: sem seletor, nada gravado;
//   uma opção     → sem seletor, mas a tela GRAVA (o dado fica completo);
//   duas ou mais  → seletor BODY na tela do ride.
// Vocabulário aberto, em inglês como o resto do catálogo: 'Coupe', 'Convertible',
// 'Hardtop' — e o que o fabricante chamar quando vier: 'Cabriolet', 'Spyder', 'Sedan',
// 'Wagon', 'Targa'... Use o nome do fabricante (o Z06 C5 é o "Z06 Hardtop", 1YY37).
export const bodyStyles: Record<string, string[]> = {}
// Edição que só saiu numa carroceria FECHA a lista (Pace Car 1998 = só conversível):
// chave 'ANO-MODELO-versão-edição'. Sem entrada aqui, vale a lista da versão.
const bodyStylesByEdition: Record<string, string[]> = {}

// Carrocerias de fábrica para a combinação escolhida. A marca entra na assinatura por
// simetria com transmissionOptionsFor (hoje nenhum MODELO se repete entre marcas).
export function bodyStylesFor(
  year: string | number | null | undefined,
  brand: string | null | undefined,
  model: string | null | undefined,
  version: string | null | undefined,
  specialEdition?: string | null,
): string[] {
  const key = `${Number(year) || 0}-${model || ''}-${version || ''}`
  if (specialEdition && specialEdition !== 'None' && bodyStylesByEdition[`${key}-${specialEdition}`]) {
    return bodyStylesByEdition[`${key}-${specialEdition}`]
  }
  return bodyStyles[key] || []
}

// CORVETTE, todas as gerações do catálogo (vettefacts, corvetteactioncenter, corvsport,
// Wikipedia C3–C8, produção por carroceria; conferido 14/set/2026). T-top / targa
// removível é CUPÊ, não carroceria à parte.
//   C3 1968–1975  cupê e conversível em todo motor (até o ZL1 69: um de cada); 1975 foi
//                 o último conversível — 1976–1982 só cupê.
//   C4 1992–1996  Base cupê e conversível; ZR-1 só cupê.
//   C5 1997       só cupê · 1998 cupê e conversível (o conversível voltou) · 1999–2000
//                 + o Hardtop (FRC, só manual) · 2001–2004 Base cupê e conversível; o
//                 Z06 (LS6) é sempre o "Z06 Hardtop" (1YY37).
//   C6 2005–2013  Base e Grand Sport cupê e conversível; Z06 e ZR1 só cupê.
//   C7/C8 2014+   cupê e conversível em TODAS as versões (Z06 C7 conversível desde 2015,
//                 ZR1 2019, Z06/E-Ray/ZR1 C8) — o teto rígido retrátil do C8 a GM chama
//                 de "Convertible".
const corvetteBodyStyles = (y: number, v: string): string[] | null => {
  if (y >= 1968 && y <= 1975) return ['Coupe', 'Convertible']
  if (y >= 1976 && y <= 1982) return ['Coupe']
  if (y >= 1992 && y <= 1996) return v.startsWith('ZR-1') ? ['Coupe'] : ['Coupe', 'Convertible']
  if (y === 1997) return ['Coupe']
  if (y === 1998) return ['Coupe', 'Convertible']
  if (y === 1999 || y === 2000) return ['Coupe', 'Convertible', 'Hardtop']
  if (y >= 2001 && y <= 2004) return v.startsWith('Z06') ? ['Hardtop'] : ['Coupe', 'Convertible']
  if (y >= 2005 && y <= 2013) return v.startsWith('Z06') || v.startsWith('ZR1') ? ['Coupe'] : ['Coupe', 'Convertible']
  if (y >= 2014) return ['Coupe', 'Convertible']
  return null
}
for (const [y, versions] of Object.entries(versionsByModelAndYear['CORVETTE'])) {
  for (const v of versions) {
    const b = corvetteBodyStyles(Number(y), v)
    if (b) bodyStyles[`${y}-CORVETTE-${v}`] = b
  }
}
// Edições que só saíram numa carroceria. As outras seguem a lista da versão: 40th (93),
// Grand Sport e Collector (96), 50th (2003), Commemorative (2004, cupê/conversível no
// Base e Hardtop no Z06), Centennial (2012), 60th (2013) e 70th (2023).
Object.assign(bodyStylesByEdition, {
  '1995-CORVETTE-Base 5.7-Indy 500 Pace Car': ['Convertible'],   // 527 feitos, todos conversíveis
  '1998-CORVETTE-Base 5.7-Indy 500 Pace Car': ['Convertible'],   // 1.163, todos conversíveis
  // O 427 Collector Edition de 2013 é o "Corvette 427 Convertible": motor LS7 do Z06, mas
  // vendido como conversível (2.552) — nunca houve Z06 conversível no C6.
  '2013-CORVETTE-Z06 7.0-427 Collector Edition': ['Convertible'],
})

// CAMARO, FIREBIRD e MUSTANG — só as carrocerias de FÁBRICA (camaros.org, thirdgen.org,
// 3rdgenformula, LSX Mag, Wikipedia, MustangSpecs, Ford Authority; 14/set/2026).
// Conversível feito por fora (ASC nos Firebird 87–90, os L98 convertidos) não conta.
// Mustang S550/S650: a Ford chama o cupê de "Fastback" — nome do fabricante; o S197 ela
// ainda chamava de "Coupe".
const camaroBodyStyles = (y: number, v: string): string[] | null => {
  if (y >= 1967 && y <= 1969) return v.startsWith('Z/28') || v.startsWith('COPO') ? ['Coupe'] : ['Coupe', 'Convertible']
  // 3ª geração: conversível só a partir de 1987, e nunca com o 350 L98.
  if (y >= 1985 && y <= 1992) return y >= 1987 && v === 'Z28 5.0 V8' ? ['Coupe', 'Convertible'] : ['Coupe']
  // 4ª geração: conversível a partir de 1994 (SS SLP 96–97 e de fábrica 98–02 também).
  if (y >= 1993 && y <= 2002) return y >= 1994 ? ['Coupe', 'Convertible'] : ['Coupe']
  // 5ª geração: SS conversível desde 2011, ZL1 desde 2013; 1LE e Z/28 só cupê.
  if (y >= 2010 && y <= 2015) {
    if (v.includes('1LE') || v.startsWith('Z/28')) return ['Coupe']
    if (v.startsWith('ZL1')) return y >= 2013 ? ['Coupe', 'Convertible'] : ['Coupe']
    return y >= 2011 ? ['Coupe', 'Convertible'] : ['Coupe']
  }
  // 6ª geração: LT1, SS e ZL1 cupê e conversível; os dois 1LE só cupê.
  if (y >= 2016 && y <= 2024) return v.includes('1LE') ? ['Coupe'] : ['Coupe', 'Convertible']
  return null
}
const firebirdBodyStyles = (y: number, v: string): string[] | null => {
  // Trans Am 1969: 8 conversíveis, todos Ram Air III; o Ram Air IV só cupê.
  if (y === 1969) return v.includes('Ram Air III') ? ['Coupe', 'Convertible'] : ['Coupe']
  if (y >= 1970 && y <= 1990) return ['Coupe']
  // 1991–92: conversível de fábrica no Trans Am 5.0 TPI; o GTA só cupê.
  if (y === 1991 || y === 1992) return v.includes('GTA') ? ['Coupe'] : ['Coupe', 'Convertible']
  if (y === 1993) return ['Coupe']
  // 4ª geração: Trans Am conversível 1994–2002; o Formula só 1994–97 (caiu por falta de pedido).
  if (y >= 1994 && y <= 2002) return v.startsWith('Formula') && y >= 1998 ? ['Coupe'] : ['Coupe', 'Convertible']
  return null
}
const mustangBodyStyles = (y: number, v: string): string[] | null => {
  if (y >= 2005 && y <= 2014) {
    if (v.startsWith('Boss 302')) return ['Coupe']
    if (v.startsWith('Shelby GT ')) return y === 2008 ? ['Coupe', 'Convertible'] : ['Coupe']   // Shelby GT conversível só 2008
    return ['Coupe', 'Convertible']                                                           // GT e Shelby GT500, todo ano
  }
  if (y >= 2015) {
    if (v.startsWith('GT 5.0')) return ['Fastback', 'Convertible']
    if (v.startsWith('GTD')) return ['Coupe']
    return ['Fastback']   // GT350/GT350R, Bullitt, Mach 1, GT500, Dark Horse, Dark Horse SC
  }
  return null
}
for (const [model, rule] of [['CAMARO', camaroBodyStyles], ['FIREBIRD', firebirdBodyStyles], ['MUSTANG', mustangBodyStyles]] as const) {
  for (const [y, versions] of Object.entries(versionsByModelAndYear[model] || {})) {
    for (const v of versions) {
      const b = rule(Number(y), v)
      if (b) bodyStyles[`${y}-${model}-${v}`] = b
    }
  }
}
Object.assign(bodyStylesByEdition, {
  // Pace Cars do Camaro 1ª geração: 1967 RS/SS conversível; 1969 Z11 = "Indy Sport Convertible".
  '1967-CAMARO-SS 5.7 V8 (L48)-Indy 500 Pace Car': ['Convertible'],
  '1967-CAMARO-SS 6.5 V8 (L35)-Indy 500 Pace Car': ['Convertible'],
  '1969-CAMARO-SS 5.7 V8 (L48)-Indy Pace Car (Z11)': ['Convertible'],
  '1969-CAMARO-SS 6.5 V8 (L35)-Indy Pace Car (Z11)': ['Convertible'],
  // Neiman Marcus Edition 2011: 100 carros, todos conversíveis (catálogo de Natal da loja).
  '2011-CAMARO-SS 6.2-Neiman Marcus Edition': ['Convertible'],
  // Bullitt 2008–09 e GT500KR 2008–09: só cupê. 50 Years Limited Edition 2015: só fastback
  // (o único conversível foi rifado para caridade, não vendido).
  '2008-MUSTANG-GT 4.6-Bullitt': ['Coupe'],
  '2009-MUSTANG-GT 4.6-Bullitt': ['Coupe'],
  '2008-MUSTANG-Shelby GT500 5.4 SC-GT500KR': ['Coupe'],
  '2009-MUSTANG-Shelby GT500 5.4 SC-GT500KR': ['Coupe'],
  '2015-MUSTANG-GT 5.0-50 Years Limited Edition': ['Fastback'],
})

// OS PRECEDENTES (14/set/2026, Márcio: «prefiro o body separado») — carroceria que antes
// vinha costurada na versão ou na edição especial e agora mora só aqui. Os rides que já
// existiam com o nome antigo são reescritos por MIGRATION_body_style_precedentes.sql.
//   Porsche 911 997.1   'Turbo Coupe/Cabriolet 3.6 H6' → 'Turbo 3.6 H6' + Coupe/Cabriolet
//   BMW M5              'E60 Sedan' / 'F10 Sedan' → 'E60' / 'F10' (o E61 Touring saiu do catálogo)
//   Mercedes-AMG S63    'V222 Sedan' / 'C217 Coupe' / 'A217 Cabriolet' → só o chassi
//   Cadillac CTS-V      edições 'Coupe' / 'Wagon' ('None' era o sedã) → carroceria
//   Mitsubishi Eclipse  edição 'Spyder' do GS-T → carroceria 'Spyder' (nome da Mitsubishi)
//   Firebird GTA 1988   edição 'GTA Notchback' → carroceria 'Notchback' (RPO AA8, 1988)
// Ficam de fora de propósito: WideBody (Charger/Challenger — é trim, muda motor de roda,
// para-lama e peça), ESV (Escalade-V — entre-eixos) e 90/110/130 (Defender — entre-eixos).
bodyStyles['2007-911-Turbo 3.6 H6'] = ['Coupe']
for (const y of [2008, 2009]) bodyStyles[`${y}-911-Turbo 3.6 H6`] = ['Coupe', 'Cabriolet']
for (let y = 2006; y <= 2010; y++) bodyStyles[`${y}-M5-E60 5.0 V10`] = ['Sedan']
for (let y = 2011; y <= 2016; y++) bodyStyles[`${y}-M5-F10 4.4 TT V8`] = ['Sedan']
for (const [y, versions] of Object.entries(versionsByModelAndYear['S63 AMG'])) {
  for (const v of versions) {
    const b = v.startsWith('V222') ? 'Sedan' : v.startsWith('C217') ? 'Coupe' : v.startsWith('A217') ? 'Cabriolet' : null
    if (b) bodyStyles[`${y}-S63 AMG-${v}`] = [b]
  }
}
for (let y = 2009; y <= 2015; y++) {
  bodyStyles[`${y}-CTS-V-CTS-V 6.2 V8 SC`] = y <= 2010 ? ['Sedan'] : y <= 2014 ? ['Sedan', 'Coupe', 'Wagon'] : ['Sedan', 'Coupe']
}
for (let y = 1995; y <= 1999; y++) {
  bodyStyles[`${y}-ECLIPSE-GS-T 2.0 Turbo`] = y >= 1996 ? ['Coupe', 'Spyder'] : ['Coupe']
  bodyStyles[`${y}-ECLIPSE-GSX 2.0 Turbo AWD`] = ['Coupe']
}
// LX da Chrysler (20/dez/2026). O Dodge Magnum (2005–2008) só existiu perua. O 300C LX
// (2005–2010) saiu sedã e Touring — a perua de exportação, montada na Magna Steyr, com o
// 5.7 e com o SRT8 6.1; o LD (2011 em diante) é só sedã.
for (const [y, versions] of Object.entries(versionsByModelAndYear['MAGNUM'])) {
  for (const v of versions) bodyStyles[`${y}-MAGNUM-${v}`] = ['Wagon']
}
for (const [y, versions] of Object.entries(versionsByModelAndYear['300C'])) {
  for (const v of versions) bodyStyles[`${y}-300C-${v}`] = Number(y) <= 2010 ? ['Sedan', 'Wagon'] : ['Sedan']
}
// GTA Notchback: vidro traseiro fixo no lugar da tampa — opção de 1988 (718 carros; a
// Pontiac cancelou em ago/1988, sobraram poucos 1989 que o catálogo não tem).
bodyStyles['1988-FIREBIRD-Trans Am GTA 5.7 V8'] = ['Coupe', 'Notchback']

// Cor restrita pela CARROCERIA: chave 'ANO-MODELO-versão-carroceria'. Lida depois das
// cores amarradas de edição (a edição manda) e antes da paleta geral do ano.
const colorsByBodyStyle: Record<string, string[]> = {
  // Hardtop C5 — cinco cores. 2000: corvsport, explícito («all colors except Millennium
  // Yellow, Dark Bowling Green, Navy Blue, Sebring Silver and Magnetic Red»). 1999: a
  // produção por cor do FRC soma 4.025 dos 4.031 nas mesmas cinco — best-effort.
  '1999-CORVETTE-Base 5.7-Hardtop': ['Arctic White', 'Black', 'Light Pewter Metallic', 'Nassau Blue Metallic', 'Torch Red'],
  '2000-CORVETTE-Base 5.7-Hardtop': ['Arctic White', 'Black', 'Light Pewter Metallic', 'Nassau Blue Metallic', 'Torch Red'],
}

const viperColorsByYear: Record<number, string[]> = {
  1992: ['Red'],
  1993: ['Red', 'Black', 'White'],
  1994: ['Red', 'Black', 'White', 'Emerald Green', 'Dandelion Yellow'],
  1995: ['Red', 'Black', 'White', 'Emerald Green', 'Dandelion Yellow'],
  // Gen 5 catalog palettes (GTC's 1-of-1 bespoke program colors are NOT catalog).
  2013: ['Adrenaline Red', 'Venom Black', 'Bright White', 'Race Yellow', 'Gunmetal Pearl', 'Shadow Blue Pearl', 'GTS Blue Pearl', 'Stryker Red Tri-Coat Pearl'],
  2014: ['Adrenaline Red', 'Venom Black', 'Bright White', 'Race Yellow', 'Gunmetal Pearl', 'Billet Silver Metallic', 'GTS-R Blue Pearl', 'Competition Blue Pearl', 'Stryker Green Tri-Coat Pearl', 'Stryker Red Tri-Coat Pearl', 'TA Orange'],
  2015: ['Adrenaline Red', 'Venom Black', 'Bright White', 'Billet Silver Metallic', 'Gunmetal Pearl', 'GTS-R Blue Pearl', 'Competition Blue Pearl', "Y'Orange", 'Stryker Orange', 'Stryker Purple', 'Stryker Green', 'Ceramic Blue', 'Anodized Carbon Matte'],
  2016: ['Adrenaline Red', 'Billet Silver Metallic', 'Venom Black', 'Bright White', 'Ceramic Blue', 'Competition Blue', 'GTS-R Blue', 'Gunmetal Pearl', 'Stryker Orange', 'Stryker Purple', "Y'Orange"],
  2017: ['Adrenaline Red', 'Venom Black', 'Viper White', 'Billet Silver Metallic', 'Gunmetal Pearl', 'GTS-R Blue Pearl', 'Competition Blue', "Y'Orange", 'Stryker Orange Tri-Coat Pearl', 'Stryker Purple Tri-Coat Pearl', 'Stryker Green Tri-Coat Pearl', 'Ceramic Blue', 'Anodized Carbon Matte'],
}

const classicChargerColorsByYear: Record<number, string[]> = {
  1968: ['Silver', 'Black', 'Medium Blue', 'Pale Blue', 'Dark Blue', 'Light Green', 'Racing Green', 'Light Gold', 'Medium Gold', 'Light Turquoise', 'Dark Turquoise', 'Bronze', 'Matador Red', 'Bright Blue', 'Burgundy', 'Sunfire Yellow', 'Avocado Green', 'White', 'Beige', 'Sierra Tan', 'Charger Red', 'Hawaiian Blue', 'Dark Green'],
  1969: ['B5 Blue', 'Black', 'Charger Red', 'F8 Green', 'White', 'Silver', 'Dark Green', 'Medium Blue', 'Bahama Yellow', 'Hemi Orange', 'Turquoise', 'Burgundy', 'Light Gold', 'Bronze'],
  1970: ['Black', 'White', 'Silver', 'B5 Blue', 'Dark Blue', 'F8 Green', 'Go Mango', 'Sublime', 'Plum Crazy', 'Hemi Orange', 'Banana', 'Green Go', 'Panther Pink', 'Butterscotch', 'Bronze', 'Rallye Red', 'Dark Tan'],
}

// LX Charger (2006-2010) factory paint by year.
const lxChargerColorsByYear: Record<number, string[]> = {
  2006: ['Brilliant Black', 'Bright Silver', 'Silver Steel', 'Cool Vanilla', 'Stone White', 'Inferno Red', 'Midnight Blue', 'Magnesium'],
  2007: ['Brilliant Black', 'Bright Silver', 'Cool Vanilla', 'Stone White', 'Inferno Red', 'TorRed', 'Steel Blue', 'Detonator Yellow'],
  2008: ['Brilliant Black', 'Bright Silver', 'Stone White', 'Inferno Red', 'TorRed', 'Steel Blue', 'HEMI Orange', 'B5 Blue', 'Detonator Yellow', 'Sub Lime'],
  2009: ['Brilliant Black', 'Bright Silver', 'Stone White', 'Inferno Red', 'TorRed', 'Steel Blue', 'HEMI Orange', 'Sub Lime', 'Deep Water Blue'],
  2010: ['Brilliant Black', 'Bright Silver', 'Stone White', 'Inferno Red', 'TorRed', 'Steel Blue', 'HEMI Orange', 'Deep Water Blue'],
}

// LD Charger (2011-2023) factory paint by year — the LD chassis ran through 2023.
const ldChargerColorsByYear: Record<number, string[]> = {
  2011: ['Pitch Black', 'Bright Silver', 'Bright White', 'Tungsten Metallic', 'Redline Red', 'Blackberry', 'Toxic Orange', 'Deep Water Blue', 'Sapphire Blue', 'White Gold'],
  2012: ['Pitch Black', 'Bright Silver', 'Bright White', 'Tungsten Metallic', 'Redline Red', 'Blackberry', 'Header Orange', 'Stinger Yellow', 'Blue Streak', 'Maximum Steel', 'White Gold'],
  2013: ['Pitch Black', 'Billet Silver', 'Bright White', 'Granite Crystal', 'Redline Red', 'Maximum Steel', 'Header Orange', 'Jazz Blue', 'Phantom Black', 'Plum Crazy', 'Copperhead', 'Ivory Tri-Coat', 'TorRed', 'White Gold'],
  2014: ['Pitch Black', 'Billet Silver', 'Bright White', 'Granite Crystal', 'Redline Red', 'Maximum Steel', 'Header Orange', 'Jazz Blue', 'Phantom Black', 'High Octane Red', 'Plum Crazy', 'Ivory Tri-Coat', 'TorRed', 'White Gold'],
  2015: ['Pitch Black', 'Granite Crystal', 'Billet Silver', 'Bright White', 'Maximum Steel', 'TorRed', 'Redline Red', 'B5 Blue', 'Jazz Blue', 'Phantom Black', 'Go Mango', 'Ivory Tri-Coat'],
  2016: ['Pitch Black', 'Granite', 'Billet Silver', 'Bright White', 'Maximum Steel', 'TorRed', 'Redline Red', 'B5 Blue', 'Contusion Blue', 'Plum Crazy', 'Go Mango', 'Green Go', 'Ivory Tri-Coat', 'Jazz Blue'],
  2017: ['Pitch Black', 'Granite', 'Billet Silver', 'White Knuckle', 'Maximum Steel', 'TorRed', 'Octane Red', 'B5 Blue', 'Contusion Blue', 'Plum Crazy', 'Go Mango', 'Green Go', 'Yellow Jacket', 'Destroyer Gray'],
  2018: ['Pitch Black', 'Granite', 'Billet Silver', 'White Knuckle', 'Maximum Steel', 'TorRed', 'Octane Red', 'Redline Red', 'B5 Blue', 'IndiGo Blue', 'Plum Crazy', 'Go Mango', 'F8 Green', 'Destroyer Gray', 'Yellow Jacket'],
  2019: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Maximum Steel', 'TorRed', 'Octane Red', 'B5 Blue', 'IndiGo Blue', 'Plum Crazy', 'Sublime', 'Go Mango', 'F8 Green', 'Destroyer Gray'],
  2020: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Hellraisin', 'TorRed', 'Octane Red', 'Frostbite', 'IndiGo Blue', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Smoke Show'],
  2021: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Hellraisin', 'TorRed', 'Octane Red', 'Frostbite', 'IndiGo Blue', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Smoke Show'],
  2022: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Hellraisin', 'TorRed', 'Octane Red', 'Frostbite', 'IndiGo Blue', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Smoke Show', 'Stinger Yellow'],
  2023: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Hellraisin', 'TorRed', 'Octane Red', 'Frostbite', 'IndiGo Blue', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Smoke Show', 'Destroyer Gray', 'B5 Blue', 'Plum Crazy', 'Sublime'],
}

// LC Challenger (2008-2014) factory paint by year.
const lcChallengerColorsByYear: Record<number, string[]> = {
  2008: ['Brilliant Black', 'Bright Silver', 'HEMI Orange', 'TorRed', 'Silver Steel', 'Steel Blue'],
  2009: ['Brilliant Black', 'Bright Silver', 'Stone White', 'Inferno Red', 'HEMI Orange', 'TorRed', 'Steel Blue', 'Detonator Yellow', 'B5 Blue', 'Sub Lime'],
  2010: ['Brilliant Black', 'Bright Silver', 'Stone White', 'Inferno Red', 'HEMI Orange', 'TorRed', 'Steel Blue', 'Detonator Yellow', 'B5 Blue', 'Plum Crazy', 'Furious Fuchsia'],
  2011: ['Pitch Black', 'Bright Silver', 'Bright White', 'Redline Red', 'Tungsten Metallic', 'Blackberry', 'Deep Water Blue', 'Toxic Orange'],
  2012: ['Pitch Black', 'Bright Silver', 'Bright White', 'Redline Red', 'Tungsten Metallic', 'Header Orange', 'Blue Streak', 'Stinger Yellow', 'Plum Crazy'],
  2013: ['Pitch Black', 'Billet Silver', 'Bright White', 'Granite Crystal', 'Redline Red', 'Header Orange', 'Jazz Blue', 'High Octane Red', 'Plum Crazy'],
  2014: ['Pitch Black', 'Billet Silver', 'Bright White', 'Granite Crystal', 'Redline Red', 'Header Orange', 'Jazz Blue', 'High Octane Red', 'Phantom Black', 'Sublime', 'Plum Crazy'],
}

// LA Challenger refresh (2015-2023) factory paint by year — Dodge's high-impact palette.
const challengerColorsByYear: Record<number, string[]> = {
  2015: ['Pitch Black', 'Granite Crystal', 'Billet Silver', 'Bright White', 'Maximum Steel', 'TorRed', 'Redline Red', 'B5 Blue', 'Jazz Blue', 'Sublime', 'Phantom Black', 'Go Mango', 'Plum Crazy', 'Ivory Tri-Coat'],
  2016: ['Pitch Black', 'Granite', 'Billet Silver', 'Bright White', 'Maximum Steel', 'TorRed', 'Redline Red', 'B5 Blue', 'Contusion Blue', 'Plum Crazy', 'Go Mango', 'Green Go', 'Yellow Jacket', 'Ivory Tri-Coat', 'Jazz Blue'],
  2017: ['Pitch Black', 'Granite', 'Billet Silver', 'White Knuckle', 'Maximum Steel', 'TorRed', 'Octane Red', 'B5 Blue', 'Contusion Blue', 'Plum Crazy', 'Go Mango', 'Green Go', 'Yellow Jacket', 'Destroyer Gray', 'Redline Red'],
  2018: ['Pitch Black', 'Granite', 'Billet Silver', 'White Knuckle', 'Maximum Steel', 'TorRed', 'Octane Red', 'B5 Blue', 'IndiGo Blue', 'Plum Crazy', 'Go Mango', 'Green Go', 'F8 Green', 'Destroyer Gray', 'Redline Red', 'Yellow Jacket'],
  2019: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Maximum Steel', 'TorRed', 'Octane Red', 'B5 Blue', 'IndiGo Blue', 'Plum Crazy', 'Go Mango', 'F8 Green', 'Destroyer Gray', 'Frostbite', 'Sublime', 'Yellow Jacket'],
  2020: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Hellraisin', 'TorRed', 'Octane Red', 'Frostbite', 'IndiGo Blue', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Destroyer Gray', 'Smoke Show', 'Gold Rush'],
  2021: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Hellraisin', 'TorRed', 'Octane Red', 'Frostbite', 'Gold Rush', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Destroyer Gray', 'Smoke Show', 'IndiGo Blue'],
  2022: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Sublime', 'TorRed', 'Octane Red', 'Frostbite', 'Plum Crazy', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Destroyer Gray', 'B5 Blue', 'Hellraisin', 'Smoke Show', 'IndiGo Blue', 'Stinger Yellow'],
  2023: ['Pitch Black', 'Triple Nickel', 'White Knuckle', 'Granite', 'Sublime', 'TorRed', 'Octane Red', 'Frostbite', 'Plum Crazy', 'Sinamon Stick', 'Go Mango', 'F8 Green', 'Destroyer Gray', 'B5 Blue'],
}

const gen5CamaroColorsByYear: Record<number, string[]> = {
  2010: ['Black', 'Silver Ice', 'Inferno Orange', 'Victory Red', 'Rally Yellow', 'Cyber Gray', 'Red Jewel', 'Imperial Blue', 'Aqua Blue', 'Synergy Green'],
  2011: ['Black', 'Silver Ice', 'Victory Red', 'Rally Yellow', 'Inferno Orange', 'Imperial Blue', 'Cyber Gray', 'Red Jewel', 'Aqua Blue', 'Synergy Green', 'Summit White'],
  2012: ['Black', 'Victory Red', 'Summit White', 'Silver Ice', 'Rally Yellow', 'Carbon Flash', 'Inferno Orange', 'Imperial Blue', 'Ashen Gray', 'Crystal Red'],
  2013: ['Black', 'Victory Red', 'Summit White', 'Silver Ice', 'Rally Yellow', 'Inferno Orange', 'Imperial Blue', 'Ashen Gray', 'Crystal Red', 'Blue Ray'],
  2014: ['Black', 'Victory Red', 'Summit White', 'Silver Ice', 'Rally Yellow', 'Inferno Orange', 'Blue Ray', 'Ashen Gray', 'Crystal Red', 'Reddish Orange'],
  2015: ['Black', 'Victory Red', 'Summit White', 'Silver Ice', 'Rally Yellow', 'Inferno Orange', 'Blue Ray', 'Ashen Gray', 'Crystal Red', 'Blue Velvet', 'Emerald Green'],
}

const gen6CamaroColorsByYear: Record<number, string[]> = {
  2016: ['Black', 'Summit White', 'Red Hot', 'Hyper Blue', 'Nightfall Gray', 'Mosaic Black', 'Bright Yellow', 'Garnet Red'],
  2017: ['Black', 'Summit White', 'Red Hot', 'Hyper Blue', 'Nightfall Gray', 'Mosaic Black', 'Bright Yellow', 'Garnet Red', 'Shock'],
  2018: ['Black', 'Summit White', 'Red Hot', 'Hyper Blue', 'Nightfall Gray', 'Mosaic Black', 'Bright Yellow', 'Garnet Red', 'Shock', 'Crush'],
  2019: ['Black', 'Summit White', 'Red Hot', 'Riverside Blue', 'Nightfall Gray', 'Mosaic Black', 'Shock', 'Crush', 'Garnet Red'],
  2020: ['Black', 'Summit White', 'Red Hot', 'Riverside Blue', 'Nightfall Gray', 'Mosaic Black', 'Shock', 'Crush', 'Wild Cherry'],
  2021: ['Black', 'Summit White', 'Red Hot', 'Riverside Blue', 'Nightfall Gray', 'Rapid Blue', 'Shock', 'Wild Cherry'],
  2022: ['Black', 'Summit White', 'Red Hot', 'Riverside Blue', 'Nightfall Gray', 'Rapid Blue', 'Shock', 'Wild Cherry', 'Radiant Red'],
  2023: ['Black', 'Summit White', 'Red Hot', 'Riverside Blue', 'Nightfall Gray', 'Rapid Blue', 'Shock', 'Wild Cherry', 'Radiant Red'],
  2024: ['Black', 'Summit White', 'Red Hot', 'Riverside Blue', 'Nightfall Gray', 'Rapid Blue', 'Vivid Orange', 'Wild Cherry', 'Radiant Red', 'Panther Black', 'Panther Matte Black'],
}

const corvetteColorsByYear: Record<number, string[]> = {
  // C3 factory paint, year by year (chrome-bumper years through the 1982 finale).
  1968: ['Tuxedo Black', 'Polar White', 'Rally Red', 'LeMans Blue', 'Bridgehampton Blue', 'International Blue', 'British Green', 'Safari Yellow', 'Silverstone Silver', 'Cordovan Maroon', 'Corvette Bronze'],
  1969: ['Tuxedo Black', 'Can-Am White', 'Monza Red', 'LeMans Blue', 'Riverside Gold', 'Fathom Green', 'Daytona Yellow', 'Cortez Silver', 'Burgundy', 'Monaco Orange'],
  1970: ['Classic White', 'Monza Red', 'Marlboro Maroon', 'Mulsanne Blue', 'Bridgehampton Blue', 'Donnybrooke Green', 'Laguna Gray', 'Cortez Silver', 'Ontario Orange', 'Corvette Bronze'],
  1971: ['Classic White', 'Nevada Silver', 'Mille Miglia Red', 'Mulsanne Blue', 'Bridgehampton Blue', 'Brands Hatch Green', 'Sunflower Yellow', 'War Bonnet Yellow', 'Ontario Orange', 'Steel Cities Gray'],
  1972: ['Classic White', 'Pewter Silver', 'Bryar Blue', 'Targa Blue', 'Elkhart Green', 'Mille Miglia Red', 'Sunflower Yellow', 'War Bonnet Yellow', 'Ontario Orange', 'Steel Cities Gray'],
  1973: ['Classic White', 'Silver', 'Medium Blue', 'Dark Blue', 'Blue-Green', 'Elkhart Green', 'Yellow', 'Yellow Metallic', 'Mille Miglia Red', 'Orange', 'Medium Orange'],
  1974: ['Classic White', 'Silver Mist', 'Corvette Medium Blue', 'Dark Blue', 'Gray', 'Corvette Medium Red', 'Mille Miglia Red', 'Bright Yellow', 'Corvette Orange', 'Dark Green'],
  1975: ['Classic White', 'Silver', 'Bright Blue', 'Steel Blue', 'Bright Green', 'Bright Yellow', 'Medium Saddle', 'Orange Flame', 'Dark Red', 'Mille Miglia Red'],
  1976: ['Classic White', 'Silver', 'Bright Blue', 'Dark Green', 'Mahogany', 'Bright Yellow', 'Buckskin', 'Dark Brown', 'Red', 'Orange Flame'],
  1977: ['Classic White', 'Silver', 'Black', 'Corvette Light Blue', 'Corvette Dark Blue', 'Corvette Chartreuse', 'Corvette Yellow', 'Corvette Orange', 'Medium Red', 'Corvette Dark Red'],
  1978: ['Classic White', 'Silver Anniversary', 'Black', 'Silver / Black (Pace Car)', 'Corvette Light Beige', 'Frost Beige', 'Corvette Dark Blue', 'Corvette Light Blue', 'Corvette Yellow', 'Corvette Mahogany', 'Corvette Red', 'Dark Brown'],
  1979: ['Classic White', 'Silver', 'Black', 'Corvette Light Blue', 'Corvette Dark Blue', 'Corvette Yellow', 'Corvette Light Beige', 'Corvette Dark Brown', 'Corvette Red', 'Corvette Dark Green'],
  1980: ['Classic White', 'Silver', 'Black', 'Corvette Dark Blue', 'Frost Beige', 'Corvette Dark Brown', 'Corvette Red', 'Corvette Dark Claret', 'Corvette Yellow', 'Dark Green'],
  1981: ['White', 'Silver', 'Black', 'Bright Blue', 'Dark Blue', 'Autumn Red', 'Maroon', 'Red', 'Beige', 'Mahogany Metallic', 'Silver / Dark Blue', 'Beige / Dark Bronze'],
  1982: ['Classic White', 'Silver', 'Black', 'Silver Blue', 'Bright Blue', 'Silver Beige', 'Silver Green', 'Dark Claret', 'Red', 'Gold', 'Silver-Beige (Collector Edition)'],
  // C4 LT1 era factory paint (per CorvetteActionCenter paint codes).
  1992: ['White', 'Bright Red', 'Yellow', 'Black', 'Bright Aqua Metallic', 'Polo Green Metallic', 'Black Rose Metallic', 'Dark Red Metallic', 'Quasar Blue Metallic'],
  1993: ['White', 'Torch Red', 'Ruby Red', 'Black', 'Competition Yellow', 'Bright Aqua Metallic', 'Polo Green Metallic', 'Black Rose Metallic', 'Dark Red Metallic', 'Quasar Blue Metallic'],
  1994: ['White', 'Torch Red', 'Admiral Blue', 'Black', 'Competition Yellow', 'Copper Metallic', 'Bright Aqua Metallic', 'Polo Green Metallic', 'Black Rose Metallic', 'Dark Red Metallic'],
  1995: ['White', 'Torch Red', 'Admiral Blue', 'Black', 'Competition Yellow', 'Dark Purple Metallic', 'Bright Aqua Metallic', 'Polo Green Metallic', 'Dark Red Metallic'],
  1996: ['White', 'Torch Red', 'Admiral Blue', 'Black', 'Competition Yellow', 'Dark Purple Metallic', 'Sebring Silver Metallic', 'Bright Aqua Metallic', 'Polo Green Metallic'],
  // C5 — paleta de fábrica ano a ano (vettefacts.com com a produção por cor, cruzado com
  // Corvette Central e corvsport, 14/set/2026). As três cores EXCLUSIVAS de edição não
  // entram aqui, só em colorsByConfiguration: Radar Blue (1.163 = os Pace Cars de 1998),
  // Anniversary Red (11.632 = os 50th de 2003) e LeMans Blue (6.899 = os Commemorative
  // de 2004). O Hardtop 1999–2000 e o Z06 tinham lista curta — ver colorsByConfiguration
  // e colorsByBodyStyle.
  1997: ['Arctic White', 'Black', 'Fairway Green Metallic', 'Light Carmine Red Metallic', 'Nassau Blue Metallic', 'Sebring Silver Metallic', 'Torch Red'],
  // 1998: Aztec Gold (15 carros) e Navy Blue Metallic (14) foram cores EXPERIMENTAIS —
  // saíram de Bowling Green e foram vendidas como usadas; entram porque os carros existem.
  1998: ['Arctic White', 'Aztec Gold', 'Black', 'Fairway Green Metallic', 'Light Carmine Red Metallic', 'Light Pewter Metallic', 'Medium Purple Pearl Metallic', 'Nassau Blue Metallic', 'Navy Blue Metallic', 'Sebring Silver Metallic', 'Torch Red'],
  // 86U: corvsport e Corvette Central chamam de Magnetic Red (Metallic) até 2002 e de
  // "II" só em 2004; a vettefacts já escreve "II" desde 1999 — best-effort, confirmar.
  1999: ['Arctic White', 'Black', 'Light Pewter Metallic', 'Magnetic Red Metallic', 'Nassau Blue Metallic', 'Navy Blue Metallic', 'Sebring Silver Metallic', 'Torch Red'],
  2000: ['Arctic White', 'Black', 'Dark Bowling Green Metallic', 'Light Pewter Metallic', 'Magnetic Red Metallic', 'Millennium Yellow', 'Nassau Blue Metallic', 'Navy Blue Metallic', 'Sebring Silver Metallic', 'Torch Red'],
  2001: ['Black', 'Dark Bowling Green Metallic', 'Light Pewter Metallic', 'Magnetic Red Metallic', 'Millennium Yellow', 'Navy Blue Metallic', 'Quicksilver Metallic', 'Speedway White', 'Torch Red'],
  2002: ['Black', 'Electron Blue Metallic', 'Light Pewter Metallic', 'Magnetic Red Metallic', 'Millennium Yellow', 'Quicksilver Metallic', 'Speedway White', 'Torch Red'],
  2003: ['Black', 'Electron Blue Metallic', 'Medium Spiral Gray Metallic', 'Millennium Yellow', 'Quicksilver Metallic', 'Speedway White', 'Torch Red'],
  2004: ['Arctic White', 'Black', 'Machine Silver', 'Magnetic Red II Metallic', 'Medium Spiral Gray Metallic', 'Millennium Yellow', 'Torch Red'],
  2005:['Arctic White', 'Black', 'Daytona Sunset Orange', 'LeMans Blue', 'Machine Silver', 'Magnetic Red', 'Millennium Yellow', 'Precision Red'],
  2006: ['Arctic White', 'Black', 'Daytona Sunset Orange', 'LeMans Blue', 'Machine Silver', 'Monterey Red', 'Velocity Yellow', 'Victory Red'],
  2007: ['Arctic White', 'Atomic Orange', 'Black', 'LeMans Blue', 'Machine Silver', 'Monterey Red', 'Velocity Yellow', 'Victory Red'],
  2008: ['Arctic White', 'Atomic Orange', 'Black', 'Crystal Red', 'Jetstream Blue', 'Machine Silver', 'Velocity Yellow', 'Victory Red'],
  2009: ['Arctic White', 'Atomic Orange', 'Black', 'Blade Silver', 'Crystal Red', 'Cyber Gray', 'Jetstream Blue', 'Velocity Yellow', 'Victory Red'],
  2010: ['Arctic White', 'Black', 'Blade Silver', 'Crystal Red', 'Cyber Gray', 'Inferno Orange', 'Jetstream Blue', 'Supersonic Blue', 'Torch Red', 'Velocity Yellow'],
  2011: ['Arctic White', 'Black', 'Blade Silver', 'Crystal Red', 'Cyber Gray', 'Inferno Orange', 'Jetstream Blue', 'Supersonic Blue', 'Torch Red', 'Velocity Yellow'],
  2012: ['Arctic White', 'Black', 'Blade Silver', 'Carlisle Blue', 'Crystal Red', 'Cyber Gray', 'Inferno Orange', 'Supersonic Blue', 'Torch Red', 'Velocity Yellow'],
  2013: ['Arctic White', 'Black', 'Blade Silver', 'Crystal Red', 'Cyber Gray', 'Laguna Blue', 'Night Race Blue', 'Torch Red', 'Velocity Yellow'],
  2014: ['Arctic White', 'Black', 'Blade Silver', 'Crystal Red', 'Cyber Gray', 'Laguna Blue', 'Lime Rock Green', 'Night Race Blue', 'Torch Red', 'Velocity Yellow'],
  2015: ['Arctic White', 'Black', 'Blade Silver', 'Crystal Red', 'Daytona Sunrise Orange', 'Laguna Blue', 'Night Race Blue', 'Shark Gray', 'Torch Red', 'Velocity Yellow'],
  2016: ['Admiral Blue', 'Arctic White', 'Black', 'Blade Silver', 'Corvette Racing Yellow', 'Daytona Sunrise Orange', 'Laguna Blue', 'Long Beach Red', 'Night Race Blue', 'Shark Gray', 'Torch Red'],
  2017: ['Admiral Blue', 'Arctic White', 'Black', 'Black Rose', 'Blade Silver', 'Corvette Racing Yellow', 'Long Beach Red', 'Sterling Blue', 'Torch Red', 'Watkins Glen Gray'],
  2018: ['Admiral Blue', 'Arctic White', 'Black', 'Black Rose', 'Blade Silver', 'Ceramic Matrix Gray', 'Corvette Racing Yellow', 'Long Beach Red', 'Sebring Orange', 'Torch Red', 'Watkins Glen Gray'],
  2019: ['Admiral Blue', 'Arctic White', 'Black', 'Blade Silver', 'Ceramic Gray', 'Corvette Yellow', 'Elkhart Blue', 'Long Beach Red', 'Sebring Orange', 'Shadow Gray', 'Torch Red', 'Watkins Glen Gray'],
  2020: ['Arctic White', 'Black', 'Accelerate Yellow', 'Blade Silver', 'Ceramic Matrix Gray', 'Elkhart Lake Blue', 'Long Beach Red', 'Rapid Blue', 'Sebring Orange', 'Shadow Gray', 'Torch Red', 'Zeus Bronze'],
  2021: ['Arctic White', 'Black', 'Accelerate Yellow', 'Ceramic Matrix Gray', 'Elkhart Lake Blue', 'Rapid Blue', 'Red Mist', 'Sebring Orange', 'Shadow Gray', 'Silver Flare', 'Torch Red', 'Zeus Bronze'],
  2022: ['Arctic White', 'Black', 'Accelerate Yellow', 'Amplify Orange', 'Caffeine', 'Ceramic Matrix Gray', 'Elkhart Lake Blue', 'Hypersonic Gray', 'Rapid Blue', 'Red Mist', 'Silver Flare', 'Torch Red'],
  2023: ['Arctic White', 'Black', 'Accelerate Yellow', 'Amplify Orange', 'Carbon Flash', 'Caffeine', 'Ceramic Matrix Gray', 'Elkhart Lake Blue', 'Hypersonic Gray', 'Rapid Blue', 'Red Mist', 'Silver Flare', 'Torch Red', 'White Pearl'],
  2024: ['Arctic White', 'Black', 'Accelerate Yellow', 'Amplify Orange', 'Cacti Green', 'Carbon Flash', 'Ceramic Matrix Gray', 'Elkhart Lake Blue', 'Hypersonic Gray', 'Rapid Blue', 'Red Mist', 'Silver Flare', 'Torch Red'],
  2025: ['Arctic White', 'Black', 'Competition Yellow', 'Hysteria Purple', 'Rapid Blue', 'Red Mist', 'Riptide Blue', 'Sebring Orange', 'Silver Flare', 'Torch Red'],
  2026: ['Admiral Blue', 'Arctic White', 'Black', 'Blade Silver', 'Competition Yellow', 'Hysteria Purple', 'Rapid Blue', 'Red Mist', 'Riptide Blue', 'Roswell Green', 'Sebring Orange', 'Torch Red'],
}

const mustangColorsByYear: Record<number, string[]> = {
  // S197 launch years (2005–2006) — the GT palette, before any Shelby existed.
  2005: ['Performance White', 'Black', 'Satin Silver', 'Redfire', 'Torch Red', 'Legend Lime', 'Screaming Yellow', 'Windveil Blue', 'Mineral Grey'],
  2006: ['Performance White', 'Black', 'Satin Silver', 'Redfire', 'Torch Red', 'Screaming Yellow', 'Windveil Blue', 'Tungsten Grey', 'Vista Blue'],
  // S197 GT500 era (2007–2014) — best-effort GT500 palettes.
  2007: ['Performance White', 'Black', 'Tungsten Grey', 'Vista Blue', 'Torch Red', 'Alloy', 'Grabber Orange'],
  2008: ['Performance White', 'Black', 'Vapor Silver', 'Vista Blue', 'Torch Red', 'Dark Candy Apple Red', 'Brilliant Silver'],
  2009: ['Performance White', 'Black', 'Brilliant Silver', 'Vista Blue', 'Torch Red', 'Dark Candy Apple Red', 'Grabber Blue'],
  2010: ['Performance White', 'Black', 'Brilliant Silver', 'Grabber Blue', 'Torch Red', 'Sunset Gold', 'Kona Blue', 'Sterling Grey'],
  2011: ['Performance White', 'Black', 'Ingot Silver', 'Grabber Blue', 'Race Red', 'Kona Blue', 'Sterling Grey', 'Yellow Blaze'],
  2012: ['Performance White', 'Black', 'Ingot Silver', 'Grabber Blue', 'Race Red', 'Kona Blue', 'Sterling Grey', 'Lava Red'],
  2013: ['Performance White', 'Black', 'Ingot Silver', 'Grabber Blue', 'Race Red', 'Deep Impact Blue', 'Sterling Grey', 'Gotta Have It Green', 'School Bus Yellow'],
  2014: ['Oxford White', 'Black', 'Ingot Silver', 'Grabber Blue', 'Race Red', 'Deep Impact Blue', 'Sterling Grey', 'Gotta Have It Green', 'Ruby Red'],
  2015: ['Oxford White', 'Shadow Black', 'Ingot Silver', 'Magnetic', 'Guard', 'Race Red', 'Ruby Red', 'Competition Orange', 'Deep Impact Blue', 'Triple Yellow'],
  2016: ['Oxford White', 'Shadow Black', 'Ingot Silver', 'Magnetic', 'Avalanche Gray', 'Guard', 'Race Red', 'Ruby Red', 'Competition Orange', 'Deep Impact Blue', 'Triple Yellow'],
  2017: ['Oxford White', 'White Platinum', 'Shadow Black', 'Ingot Silver', 'Magnetic', 'Avalanche Gray', 'Race Red', 'Ruby Red', 'Lightning Blue', 'Grabber Blue', 'Triple Yellow'],
  2018: ['Oxford White', 'Shadow Black', 'Ingot Silver', 'Magnetic', 'Lead Foot Gray', 'Race Red', 'Ruby Red', 'Lightning Blue', 'Kona Blue', 'Royal Crimson', 'Orange Fury', 'Triple Yellow'],
  2019: ['Oxford White', 'Shadow Black', 'Ingot Silver', 'Magnetic', 'Race Red', 'Ruby Red', 'Velocity Blue', 'Kona Blue', 'Need for Green', 'Orange Fury', 'Dark Highland Green', 'Triple Yellow'],
  2020: ['Oxford White', 'Shadow Black', 'Iconic Silver', 'Magnetic', 'Race Red', 'Velocity Blue', 'Kona Blue', 'Grabber Lime', 'Twister Orange', 'Rapid Red', 'Dark Highland Green'],
  2021: ['Oxford White', 'Shadow Black', 'Iconic Silver', 'Carbonized Gray', 'Race Red', 'Velocity Blue', 'Antimatter Blue', 'Grabber Yellow', 'Rapid Red', 'Fighter Jet Gray'],
  2022: ['Oxford White', 'Shadow Black', 'Iconic Silver', 'Carbonized Gray', 'Dark Matter Gray', 'Race Red', 'Grabber Blue', 'Brittany Blue', 'Atlas Blue', 'Eruption Green', 'Cyber Orange', 'Mischievous Purple'],
  2023: ['Oxford White', 'Shadow Black', 'Iconic Silver', 'Carbonized Gray', 'Dark Matter Gray', 'Race Red', 'Grabber Blue', 'Brittany Blue', 'Atlas Blue', 'Eruption Green', 'Mischievous Purple'],
  2024: ['Oxford White', 'Shadow Black', 'Iconic Silver', 'Carbonized Gray', 'Dark Matter Gray', 'Race Red', 'Rapid Red', 'Grabber Blue', 'Atlas Blue', 'Vapor Blue', 'Yellow Splash', 'Blue Ember'],
  2025: ['Oxford White', 'Wimbledon White', 'Shadow Black', 'Iconic Silver', 'Carbonized Gray', 'Race Red', 'Grabber Blue', 'Vapor Blue', 'Molten Magenta', 'Intense Lime Yellow', 'Blue Ember', 'Indulgent Blue'],
  2026: ['Oxford White', 'Shadow Black', 'Carbonized Gray', 'Iconic Silver', 'Race Red', 'Grabber Blue', 'Vapor Blue', 'Adriatic Blue', 'Orange Fury', 'Molten Magenta', 'Blue Ember'],
}

// Ram 1500 TRX factory palette per year (regular colors; edition exclusives are
// forced via colorsByConfiguration). Hydro Blue dropped for 2024; 2024 added
// Delmonico Red, Night Edge Blue and Harvest Sunrise.
const trxColorsByYear: Record<number, string[]> = {
  2021: ['Bright White', 'Flame Red', 'Diamond Black Crystal Pearl', 'Hydro Blue Pearl', 'Granite Crystal Metallic', 'Billet Silver Metallic'],
  2022: ['Bright White', 'Flame Red', 'Diamond Black Crystal Pearl', 'Hydro Blue Pearl', 'Granite Crystal Metallic', 'Billet Silver Metallic'],
  2023: ['Bright White', 'Flame Red', 'Diamond Black Crystal Pearl', 'Hydro Blue Pearl', 'Granite Crystal Metallic', 'Billet Silver Metallic'],
  2024: ['Bright White', 'Flame Red', 'Diamond Black Crystal Pearl', 'Granite Crystal Metallic', 'Billet Silver Metallic', 'Delmonico Red Pearl', 'Night Edge Blue', 'Harvest Sunrise'],
  // 2027 TRX SRT — the 8 announced colors (order-bank article + owner-forum paint
  // codes: PW7/PXJ/PSE/PCG/PR6/PG9/PF2); Goldilocks is late availability.
  2027: ['Bright White', 'Diamond Black', 'Silver Zynith', 'Forged Blue', 'Molten Red', 'Serrano Green', 'Spitfire Orange', 'Goldilocks'],
}

const colorsByConfiguration: Record<string, string[]> = {
  // Ram 1500 TRX edition-exclusive (forced) colors.
  // Viper Gen 5 — edition-forced colors + the TA limited palettes.
  '2013-VIPER-GTS 8.4 V10-Launch Edition': ['GTS Blue Pearl'],
  '2014-VIPER-GTS 8.4 V10-Anodized Carbon': ['Anodized Carbon Matte'],
  '2014-VIPER-TA 8.4 V10-None': ['TA Orange', 'Venom Black', 'Bright White'],
  '2015-VIPER-GTS 8.4 V10-Ceramic Blue Edition': ['Ceramic Blue'],
  '2015-VIPER-TA 8.4 V10-None': ['Competition Blue Pearl', "Y'Orange", 'Venom Black'],
  '2017-VIPER-ACR 8.4 V10-1:28 Edition': ['Venom Black'],
  '2017-VIPER-ACR 8.4 V10-VoooDoo II Edition': ['Venom Black'],
  '2017-VIPER-ACR 8.4 V10-GTS-R Commemorative Edition': ['Pearl White'],
  '2017-VIPER-ACR 8.4 V10-Snakeskin Edition': ['Snakeskin Green'],
  '2017-VIPER-GTC 8.4 V10-Snakeskin Edition': ['Snakeskin Green'],
  '2017-VIPER-ACR 8.4 V10-Dodge Dealer Edition': ['Viper White'],
  '2021-1500-TRX 6.2 SC-Launch Edition': ['Anvil'],
  '2022-1500-TRX 6.2 SC-Ignition Edition': ['Ignition Orange'],
  '2022-1500-TRX 6.2 SC-Sandblast Edition': ['Mojave Sand'],
  '2023-1500-TRX 6.2 SC-Havoc Edition': ['Baja Yellow'],
  '2023-1500-TRX 6.2 SC-Lunar Edition': ['Ceramic Grey'],
  '2024-1500-TRX 6.2 SC-Final Edition': ['Delmonico Red Pearl', 'Night Edge Blue', 'Harvest Sunrise'],
  '2010-CAMARO-SS 6.2-Synergy Green Edition': ['Synergy Green'],
  '2010-CAMARO-SS 6.2-Transformers Edition': ['Rally Yellow'],
  '2010-CAMARO-SS 6.2-Indy Pace Car Edition': ['Silver Ice', 'Inferno Orange'],
  '2011-CAMARO-SS 6.2-Neiman Marcus Edition': ['Deep Bordeaux'],
  '2011-CAMARO-SS 6.2-Synergy Series': ['Summit White', 'Black', 'Victory Red'],
  '2012-CAMARO-SS 6.2-45th Anniversary': ['Carbon Flash'],
  '2012-CAMARO-ZL1 6.2 SC-45th Anniversary': ['Carbon Flash'],
  '2012-CAMARO-SS 6.2-Transformers Edition': ['Rally Yellow'],
  '2012-CAMARO-SS 6.2-Honor and Valor Edition': ['Summit White', 'Black'],
  '2013-CAMARO-SS 6.2-Dusk Edition': ['Black'],
  '2013-CAMARO-SS 6.2-Hot Wheels Edition': ['Rally Yellow'],
  '2013-CAMARO-SS 1LE 6.2-Hot Wheels Edition': ['Rally Yellow'],
  '2014-CAMARO-SS 6.2-Spring Edition': ['Summit White'],
  '2015-CAMARO-SS 6.2-Green Flash Edition': ['Emerald Green'],
  '2015-CAMARO-SS 1LE 6.2-Green Flash Edition': ['Emerald Green'],
  '2015-CAMARO-SS 6.2-Commemorative Edition': ['Rally Yellow', 'Black'],
  '2017-CAMARO-SS 6.2-50th Anniversary': ['Nightfall Gray'],
  '2024-CAMARO-LT1 6.2-Panther Collector Edition': ['Panther Matte Black'],
  '2024-CAMARO-SS 6.2-Panther Collector Edition': ['Panther Matte Black'],
  '2024-CAMARO-ZL1 6.2-Panther Collector Edition': ['Panther Matte Black'],
  // C4 special-edition forced colors.
  '1993-CORVETTE-Base 5.7-40th Anniversary': ['Ruby Red'],
  '1993-CORVETTE-ZR-1 5.7-40th Anniversary': ['Ruby Red'],
  '1995-CORVETTE-Base 5.7-Indy 500 Pace Car': ['Dark Purple Metallic'],
  '1996-CORVETTE-Base 5.7-Grand Sport': ['Admiral Blue'],
  '1996-CORVETTE-Base 5.7-Collector Edition': ['Sebring Silver Metallic'],
  // Corvette C5 — cores amarradas das três edições, e a lista curta do Z06 por ano.
  // Pace Car 1998: a Chevrolet anunciou "Radar Blue"; o adesivo de janela diz "Pace Car
  // Purple Metallic" (é um roxo) — best-effort no nome, a cor é uma só. Rodas amarelas.
  '1998-CORVETTE-Base 5.7-Indy 500 Pace Car': ['Radar Blue (Pace Car Purple)'],
  '2003-CORVETTE-Base 5.7-50th Anniversary': ['Anniversary Red Metallic'],
  '2004-CORVETTE-Base 5.7-Commemorative Edition': ['LeMans Blue'],
  '2004-CORVETTE-Z06 5.7-Commemorative Edition': ['LeMans Blue'],
  // Z06 sem edição: só as cores que o Z06 teve (produção por cor da vettefacts 2001–2002;
  // 2003 pela lista de 5 cores do Z06; 2004 por corvsport + CorvetteForum — a vettefacts
  // diz "todas menos Magnetic Red II e Medium Spiral Gray", o que incluiria o Arctic
  // White; ficou de fora: best-effort, confirmar).
  '2001-CORVETTE-Z06 5.7-None': ['Black', 'Millennium Yellow', 'Quicksilver Metallic', 'Speedway White', 'Torch Red'],
  '2002-CORVETTE-Z06 5.7-None': ['Black', 'Electron Blue Metallic', 'Millennium Yellow', 'Quicksilver Metallic', 'Torch Red'],
  '2003-CORVETTE-Z06 5.7-None': ['Black', 'Electron Blue Metallic', 'Millennium Yellow', 'Quicksilver Metallic', 'Torch Red'],
  '2004-CORVETTE-Z06 5.7-None': ['Black', 'Machine Silver', 'Millennium Yellow', 'Torch Red'],
  '2023-CORVETTE-Stingray 6.2-70th Anniversary': ['White Pearl', 'Carbon Flash'],
  '2023-CORVETTE-Z06 5.5-70th Anniversary': ['White Pearl', 'Carbon Flash'],
  // Corvette C6 special-edition forced colors.
  '2007-CORVETTE-Z06 7.0-Ron Fellows ALMS GT1 Edition': ['Arctic White'],
  '2008-CORVETTE-Z06 7.0-427 Limited Edition': ['Crystal Red', 'Arctic White', 'Black'],
  '2009-CORVETTE-Base 6.2-GT1 Championship Edition': ['Velocity Yellow', 'Black'],
  '2009-CORVETTE-Z06 7.0-GT1 Championship Edition': ['Velocity Yellow', 'Black'],
  '2011-CORVETTE-Z06 7.0-Carbon Limited Edition': ['Supersonic Blue', 'Inferno Orange'],
  '2012-CORVETTE-Base 6.2-Centennial Edition': ['Carbon Flash'],
  '2012-CORVETTE-Grand Sport 6.2-Centennial Edition': ['Carbon Flash'],
  '2012-CORVETTE-Z06 7.0-Centennial Edition': ['Carbon Flash'],
  '2012-CORVETTE-ZR1 6.2 SC-Centennial Edition': ['Carbon Flash'],
  '2013-CORVETTE-Base 6.2-60th Anniversary': ['Arctic White'],
  '2013-CORVETTE-Grand Sport 6.2-60th Anniversary': ['Arctic White'],
  '2013-CORVETTE-Z06 7.0-60th Anniversary': ['Arctic White'],
  '2013-CORVETTE-ZR1 6.2 SC-60th Anniversary': ['Arctic White'],
  '2023-CHALLENGER-R/T ScatPack 6.4-Swinger': ['Sublime', 'F8 Green', 'White Knuckle'],
  '2023-CHALLENGER-R/T ScatPack WideBody 6.4-Swinger': ['Sublime', 'F8 Green', 'White Knuckle'],
  '2023-CHARGER-SRT HellCat RedEye WideBody 6.2-King Daytona': ['Go Mango'],
  '2025-DURANGO-SRT HellCat 6.2-Silver Bullet': ['Triple Nickel'],
  '2025-DURANGO-SRT HellCat 6.2-Hammerhead': ['Hammerhead Gray'],
  '2025-DURANGO-SRT HellCat 6.2-Brass Monkey': ['Red Oxide'],
  '2026-DURANGO-SRT HellCat 6.2-None': durangoColors2026,
  '2026-DURANGO-SRT HellCat 6.2-JailBreak': durangoColors2026JailBreak,
  '2023-F150-5.2L SC V8 Raptor R-None': raptorRColors,
  '2024-F150-5.2L SC V8 Raptor R-None': raptorRColors,
  '2025-F150-5.2L SC V8 Raptor R-None': raptorRColors,
  '2026-F150-5.2L SC V8 Raptor R-None': raptorRColors,
  // Mustang editions / versions with a forced or exclusive color set.
  '2015-MUSTANG-GT 5.0-50 Years Limited Edition': ['Wimbledon White', 'Kona Blue'],
  '2019-MUSTANG-Bullitt 5.0-None': ['Dark Highland Green', 'Shadow Black'],
  '2020-MUSTANG-Bullitt 5.0-None': ['Dark Highland Green', 'Shadow Black'],
  '2020-MUSTANG-Shelby GT350 5.2-Heritage Edition': ['Wimbledon White'],
  '2020-MUSTANG-Shelby GT350R 5.2-Heritage Edition': ['Wimbledon White'],
  '2022-MUSTANG-GT 5.0-Ice White Edition': ['Oxford White'],
  '2022-MUSTANG-Shelby GT500 5.2 SC-Heritage Edition': ['Brittany Blue'],
  '2025-MUSTANG-GT 5.0-60th Anniversary': ['Race Red', 'Vapor Blue', 'Wimbledon White', 'Brittany Blue'],
  // Mercedes-AMG S63 W222 — as três edições saíram com a pintura amarrada de fábrica.
  // Alubeam Silver (alto brilho, capota de lona vermelha) é EXCLUSIVA da Edition 130 e
  // por isso não existe na paleta geral; as outras duas restringem cores que a linha
  // normal também oferecia.
  '2015-S63 AMG-C217 5.5 TT V8 4MATIC-Edition 1': ['designo Alanite Grey Magno'],
  '2017-S63 AMG-A217 5.5 TT V8 4MATIC-Edition 130': ['Alubeam Silver'],
  '2018-S63 AMG-C217 4.0 TT V8 4MATIC+-Yellow Night Edition': ['designo Selenite Grey Magno', 'designo Night Black Magno'],
}

// ── Paletas dos carros de 21/dez/2026 (bloco «RIDES QUE FALTAVAM», no fim do arquivo) ──
// Porsche 911 (992.1) ano-modelo 2024: a paleta de série + as «Special Colors» da Porsche
// USA para o Turbo S e a linha GTS. Chalk é o nome americano do Crayon («branco giz»).
const porsche992Colors2024 = ['White', 'Black', 'Guards Red', 'Racing Yellow', 'Carrara White Metallic', 'Jet Black Metallic', 'GT Silver Metallic', 'Agate Grey Metallic', 'Gentian Blue Metallic', 'Ice Grey Metallic', 'Chalk', 'Carmine Red', 'Shark Blue', 'Ruby Star Neo', 'Arctic Grey']
// Ford GT 2005–2006: seis cores nos dois anos; Tungsten Grey só em 2006. O Heritage
// (pintura Gulf, 2006) é pacote de pintura = edição especial, ainda fora do catálogo.
const fordGtColorsByYear: Record<number, string[]> = {
  2005: ['Centennial White', 'Mark II Black', 'Mark IV Red', 'Midnight Blue', 'Quick Silver', 'Speed Yellow'],
  2006: ['Centennial White', 'Mark II Black', 'Mark IV Red', 'Midnight Blue', 'Quick Silver', 'Speed Yellow', 'Tungsten Grey'],
}

export function getAvailableColors(year: number, brand: string, model: string, version: string, specialEdition: string, bodyStyle?: string | null): string[] {
  const key = `${year}-${model}-${version}-${specialEdition}`
  if (colorsByConfiguration[key]) return colorsByConfiguration[key]
  if (bodyStyle && colorsByBodyStyle[`${year}-${model}-${version}-${bodyStyle}`]) return colorsByBodyStyle[`${year}-${model}-${version}-${bodyStyle}`]
  if (model === 'DEFENDER') return landRoverDefenderColors
  if (model === 'M5') return year >= 2011 ? bmwM5F10Colors : bmwM5E60Colors
  if (model === 'M3' && year <= 2006) return []   // E46: sem paleta conferida — não herda a do G80
  if (model === 'M3') return specialEdition === 'CS' ? bmwM3CSColors : bmwM3G80Colors
  if (model === 'X6') return bmwX6G06Colors
  if (model === '911' && year >= 2019) return year === 2024 ? porsche992Colors2024 : []   // 992: só o 2024 tem paleta
  if (model === '911') return porsche997TurboColors
  // Paleta única para a geração W222 inteira: a lista de fábrica mexeu ao longo dos anos
  // (Palladium Silver e Verde Brook somem depois de 2016, Dune Silver e os designo
  // MANUFAKTUR só aparecem no fim), mas o ano exato de entrada/saída de cada cor não está
  // confirmado — recortar por ano exigiria precisão que não se tem. Sem este if o carro
  // cairia no fallback final e ofereceria tinta Mopar (Go Mango num S63).
  if (model === 'S63 AMG') return mercedesS63W222Colors
  if (model === 'AMG GT') return []   // C190/R190: sem paleta conferida — não herda a tinta Mopar do fallback
  if (model === 'CAMARO' && camaroGen1ColorsByYear[year]) return camaroGen1ColorsByYear[year]
  if (model === 'CAMARO' && camaroGen3ColorsByYear[year]) return camaroGen3ColorsByYear[year]
  if (model === 'CAMARO' && fbodyGen4ColorsByYear[year]) return fbodyGen4ColorsByYear[year]
  if (model === 'FIREBIRD' && firebirdGen12ColorsByYear[year]) return firebirdGen12ColorsByYear[year]
  if (model === 'FIREBIRD' && firebirdGen3ColorsByYear[year]) return firebirdGen3ColorsByYear[year]
  if (model === 'FIREBIRD' && fbodyGen4ColorsByYear[year]) return fbodyGen4ColorsByYear[year]
  if (model === '300C') return c300ColorsByYear(year)
  if (model === 'CAMARO' && gen5CamaroColorsByYear[year]) return gen5CamaroColorsByYear[year]
  if (model === 'CAMARO' && gen6CamaroColorsByYear[year]) return gen6CamaroColorsByYear[year]
  if (model === 'CHARGER' && classicChargerColorsByYear[year]) return classicChargerColorsByYear[year]
  if (model === 'OPALA') return opala1974Colors
  if (model === 'D20') return d20Colors
  if (model === 'MAGNUM' && magnumColorsByYear[year]) return magnumColorsByYear[year]
  if (model === 'CHARGER' && lxChargerColorsByYear[year]) return lxChargerColorsByYear[year]
  if (model === 'CHARGER' && ldChargerColorsByYear[year]) return ldChargerColorsByYear[year]
  if (model === 'CHALLENGER' && lcChallengerColorsByYear[year]) return lcChallengerColorsByYear[year]
  if (model === 'CHALLENGER' && challengerColorsByYear[year]) return challengerColorsByYear[year]
  if (model === 'VIPER' && viperColorsByYear[year]) return viperColorsByYear[year]
  if (model === 'CORVETTE' && corvetteColorsByYear[year]) return corvetteColorsByYear[year]
  if (model === 'MUSTANG' && mustangColorsByYear[year]) return mustangColorsByYear[year]
  if (model === 'CTS-V') return ctsV2Colors
  if (model === 'ESCALADE-V') return escaladeVColors
  if (model === 'ESCALADE') return escaladeColorsFor(year)
  if (model === 'AVALANCHE') return avalancheGen2Colors
  if (model === 'ECLIPSE') return eclipse2gColors
  if (model === 'DURANGO' && year === 2026) return durangoColors2026
  if (model === 'DURANGO') return durangoColors
  if (model === 'GRAND CHEROKEE' && year <= 2004) return grandCherokeeZjColors
  if (model === 'GRAND CHEROKEE') return grandCherokeeColors
  if (model === '1500' && version.includes('TRX') && trxColorsByYear[year]) return trxColorsByYear[year]
  // 5th-gen DT (2019+) runs its own palette — the 4th-gen colours above it are
  // a different era and would offer paint that truck never came in.
  if (model === '1500' && year >= 2019) return ramDtColors
  if (brand === 'RAM') return ramColors
  if (model === 'F150' && year <= 2004) return svtLightningColors
  if (model === 'BRONCO') return broncoRaptorColors
  if (model === 'GT' && brand === 'FORD') return fordGtColorsByYear[year] || []
  if (model === 'HURACAN') return []   // STO: sem paleta conferida — não cai na paleta Mopar
  if (brand === 'FORD') return fordColors
  return moparColors
}

// carData export for compatibility with new/edit ride pages
export const carData: Record<string, Record<string, Record<string, string[]>>> = {
  MOPAR: {
    DODGE: {
      CHARGER: ['Base 5.2 V8', 'R/T 6.3 V8', 'R/T 7.0 V8 HEMI', '500 6.3 V8', 'Daytona 6.6 V8', 'Daytona 7.0 V8 HEMI', 'R/T 7.2 V8', 'R/T 5.7', 'SRT8 6.1', 'SRT8 6.4', 'ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2', 'ScatPack WideBody 6.4', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2', 'SRT HellCat WideBody 6.2'],
      CHALLENGER: ['SRT8 6.1', 'SRT8 6.4', 'R/T 5.7', 'R/T ScatPack 6.4', 'SRT 392 6.4', 'SRT HellCat 6.2', 'SRT HellCat WideBody 6.2', 'SRT Demon 6.2', 'R/T ScatPack WideBody 6.4', 'SRT HellCat RedEye 6.2', 'SRT HellCat RedEye WideBody 6.2', 'SRT HellCat RedEye SuperStock 6.2', 'SRT Demon 170 6.2'],
      VIPER: ['RT/10 8.0 V10'],
      DURANGO: ['SRT HellCat 6.2'],
      MAGNUM: ['R/T 5.7', 'SRT8 6.1'],
    },
    RAM: {
      // 'TRX SRT 6.2 SC' (2027) já estava no mapa por ano, mas faltava aqui — o seletor de carro dos packs lê ESTA lista (04/10/2026).
      1500: ['1500 5.7', '1500 Rebel 5.7', 'TRX 6.2 SC', 'TRX SRT 6.2 SC'],
    },
  },
  GM: {
    CHEVROLET: {
      CAMARO: ['SS 6.2', 'SS 1LE 6.2', 'ZL1 6.2 SC', 'Z/28 7.0', 'ZL1 6.2', 'ZL1 1LE 6.2', 'LT1 6.2'],
      CORVETTE: ['Base 5.7', 'ZR-1 5.7', 'Base 6.0', 'Z06 7.0', 'Base 6.2', 'ZR1 6.2 SC', 'Grand Sport 6.2', 'Stingray 6.2', 'Z06 6.2', 'ZR1 6.2', 'Z06 5.5', 'E-Ray 6.2', 'ZR1 5.5TT'],
      OPALA: ['Standard 2.5 4cyl', 'Especial 2.5 4cyl', 'Luxo 2.5 4cyl', 'Luxo 4.1 6cyl', 'Gran Luxo 4.1 6cyl', 'SS 4.1 6cyl'],
      D20: ['Maxion S4T Plus 4cyl Turbo Diesel'],
      AVALANCHE: ['LS 5.3 V8', 'LT 5.3 V8', 'LTZ 5.3 V8'],
    },
  },
  FORD: {
    FORD: {
      BRONCO: ['3.0L TT V6 Raptor'],
      F150: ['SVT Lightning 5.4 V8 SC', 'SuperSnake 5.0L SC', '5.0L V8', '5.2L SC V8 Raptor R'],
      MUSTANG: ['GT 4.6', 'GT 5.0', 'Shelby GT 4.6', 'Boss 302 5.0', 'Shelby GT350 5.2', 'Shelby GT350R 5.2', 'Bullitt 5.0', 'Shelby GT500 5.4 SC', 'Shelby GT500 5.8 SC', 'Shelby GT500 5.2 SC', 'Mach 1 5.0', 'Dark Horse 5.0', 'GTD 5.2 SC', 'Dark Horse SC 5.2 SC'],
    },
  },
  'LAND ROVER': {
    'LAND ROVER': {
      DEFENDER: [],
    },
  },
}
// The pack builder reads the flat carData version list; fill DEFENDER with the union of
// every era's wheelbase+engine version (built from the year-keyed map above).
carData['LAND ROVER']['LAND ROVER']['DEFENDER'] = [...new Set(Object.values(versionsByModelAndYear['DEFENDER']).flat())]
carData['BMW'] = { BMW: { M5: [...new Set(Object.values(versionsByModelAndYear['M5']).flat())], M3: [...new Set(Object.values(versionsByModelAndYear['M3']).flat())], X6: [...new Set(Object.values(versionsByModelAndYear['X6']).flat())] } }
carData['MITSUBISHI'] = { MITSUBISHI: { ECLIPSE: ['GS-T 2.0 Turbo', 'GSX 2.0 Turbo AWD'] } }
carData['PORSCHE'] = { PORSCHE: { '911': [...new Set(Object.values(versionsByModelAndYear['911']).flat())] } }
// Mercedes-Benz: fabricante e marca são a mesma string, como em LAND ROVER e PORSCHE.
// Sem esta linha a marca simplesmente não existe no seletor de carro dos packs, que lê
// Object.keys(carData). A união roda AQUI porque o bloco de geração da S63 está lá em
// cima, junto das outras gerações — se estivesse no fim do arquivo (como o do 300 SEL),
// versionsByModelAndYear['S63 AMG'] ainda seria undefined nesta altura e o import
// inteiro estouraria. O 300 SEL, que é o caso contrário, entra no flat no FIM do
// arquivo, logo depois do bloco dele — ver a última linha.
carData['MERCEDES-BENZ'] = { 'MERCEDES-BENZ': { 'S63 AMG': [...new Set(Object.values(versionsByModelAndYear['S63 AMG']).flat())] } }
// Camaro flat list = union of every era's versions (modern gen5+ entries already present).
carData['GM']['CHEVROLET']['CAMARO'] = [...new Set([
  ...(carData['GM']['CHEVROLET']['CAMARO'] || []),
  ...Object.values(versionsByModelAndYear['CAMARO']).flat(),
])]
// Corvette flat list = union of every era's versions (C3 chrome-bumper years included).
carData['GM']['CHEVROLET']['CORVETTE'] = [...new Set([
  ...(carData['GM']['CHEVROLET']['CORVETTE'] || []),
  ...Object.values(versionsByModelAndYear['CORVETTE']).flat(),
])]
carData['GM']['CADILLAC'] = { 'CTS-V': ['CTS-V 6.2 V8 SC'], 'ESCALADE': escaladeAllVersions, 'ESCALADE-V': ['6.2 V8 SC'] }
// Jeep Grand Cherokee flat list = union of every Hemi year's versions.
carData['MOPAR']['JEEP'] = { 'GRAND CHEROKEE': [...new Set(Object.values(versionsByModelAndYear['GRAND CHEROKEE']).flat())] }

// Years valid for a full manufacturer/brand/model/version spec, drawn from the
// year-keyed catalog maps (used by the packs car picker's YEARS step).
export function yearsForSpec(manufacturer: string, brand: string, model: string, version: string): number[] {
  return years.filter((y) =>
    (manufacturersByYear[y] || []).includes(manufacturer) &&
    (brandsByManufacturerAndYear[manufacturer]?.[y] || []).includes(brand) &&
    (modelsByBrandAndYear[brand]?.[y] || []).includes(model) &&
    (versionsByModelAndYear[model]?.[y] || []).includes(version))
}

// Human label for a pack car entry — new shape ({manufacturer,brand,model,version,years[]})
// or legacy shape ({manufacturer,model,year}).
export function carLabel(c: any): string {
  if (!c) return '—'
  const head = [c.brand, c.model, c.version].filter(Boolean).join(' ') || c.manufacturer || '—'
  const yrs = Array.isArray(c.years) && c.years.length
    ? [...c.years].sort((a: number, b: number) => a - b).join(', ')
    : (c.year != null && c.year !== '' ? String(c.year) : '')
  return yrs ? `${head} — ${yrs}` : head
}
// ── Mercedes-Benz 300 SEL 6.3 (W109, motor M100 6.3 V8 — produção 1968–1972) ────
// O sedã "Q-ship" original: 6.332cc, 250 hp DIN, único câmbio de fábrica (Auto4).
for (let y = 1968; y <= 1972; y++) {
  if (!years.includes(y)) years.push(y)
  manufacturersByYear[y] = manufacturersByYear[y] || []
  if (!manufacturersByYear[y].includes('MERCEDES-BENZ')) manufacturersByYear[y].push('MERCEDES-BENZ')
  brandsByManufacturerAndYear['MERCEDES-BENZ'] = brandsByManufacturerAndYear['MERCEDES-BENZ'] || {}
  brandsByManufacturerAndYear['MERCEDES-BENZ'][y] = ['MERCEDES-BENZ']
  modelsByBrandAndYear['MERCEDES-BENZ'] = modelsByBrandAndYear['MERCEDES-BENZ'] || {}
  modelsByBrandAndYear['MERCEDES-BENZ'][y] = ['300 SEL']
  versionsByModelAndYear['300 SEL'] = versionsByModelAndYear['300 SEL'] || {}
  versionsByModelAndYear['300 SEL'][y] = ['6.3 (M100 V8)']
}
years.sort((a, b) => a - b)

// A 300 SEL TAMBÉM ENTRA NO FLAT — e tem de ser AQUI, não lá em cima. O bloco dela roda
// no fim do arquivo, depois da união da MERCEDES-BENZ, então versionsByModelAndYear
// ['300 SEL'] só existe a partir desta linha. Enquanto a marca não estava no flat, a
// ausência dela era invisível; agora que a S63 pôs MERCEDES-BENZ no seletor dos PACKS,
// abrir a marca e ver só a S63 seria dizer que a 300 SEL não existe.
carData['MERCEDES-BENZ']['MERCEDES-BENZ']['300 SEL'] = [...new Set(Object.values(versionsByModelAndYear['300 SEL']).flat())]

// ── CARROS DOS PACKS «UNDER DEVELOPMENT» (Márcio 06/12/2026 via Parts & Packs: «incluir no app todos os carros que não tem
// destes»). Mopar desde o 1º Gen3 HEMI, GM desde o 1º LS, Ford desde o 1º modular/Coyote. Só entra o que FALTAVA — o que já
// existia com outro nome (R/T Scat Pack = R/T ScatPack, F-150 = F150, C7 Stingray 6.2 LT1 = Stingray 6.2…) NÃO ganha um 2º
// nome: os packs é que passam a usar o nome do catálogo (lei: uma informação, um lugar). addCatalogCar registra o carro nos
// mapas por ano (seletor das rides) e no flat (seletor dos packs e o FITMENT das peças); repetir uma chamada não duplica nada.
function addCatalogCar(m: string, b: string, model: string, version: string, ys: number[]) {
  for (const y of ys) {
    if (!years.includes(y)) years.push(y)
    const mm = (manufacturersByYear[y] = manufacturersByYear[y] || []); if (!mm.includes(m)) mm.push(m)
    const bb = ((brandsByManufacturerAndYear[m] = brandsByManufacturerAndYear[m] || {})[y] = brandsByManufacturerAndYear[m][y] || []); if (!bb.includes(b)) bb.push(b)
    const mo = ((modelsByBrandAndYear[b] = modelsByBrandAndYear[b] || {})[y] = modelsByBrandAndYear[b][y] || []); if (!mo.includes(model)) mo.push(model)
    const vv = ((versionsByModelAndYear[model] = versionsByModelAndYear[model] || {})[y] = versionsByModelAndYear[model][y] || []); if (!vv.includes(version)) vv.push(version)
  }
  const flat = (((carData[m] = carData[m] || {})[b] = carData[m][b] || {})[model] = carData[m][b][model] || [])
  if (!flat.includes(version)) flat.push(version)
}
const yr = (a: number, z: number) => Array.from({ length: z - a + 1 }, (_, i) => a + i)
// MOPAR — Gen3 HEMI
addCatalogCar('MOPAR', 'CHRYSLER', '300', '300C 5.7', yr(2005, 2023))
addCatalogCar('MOPAR', 'CHRYSLER', '300', '300S 5.7', yr(2011, 2023))
addCatalogCar('MOPAR', 'CHRYSLER', '300', '300C 6.4', [2023])
addCatalogCar('MOPAR', 'CHRYSLER', '300', 'SRT8 6.1', yr(2005, 2010))
addCatalogCar('MOPAR', 'CHRYSLER', '300', 'SRT8 6.4', yr(2012, 2014))
// O mesmo carro sob o modelo '300' (o nome que os packs usam): mesma regra de carroceria do
// '300C' — LX 2005–2010 sedã e Touring (perua), LD 2011+ só sedã. Fica AQUI e não na seção
// CARROCERIA porque estas versões só passam a existir com as chamadas acima.
for (const [y, versions] of Object.entries(versionsByModelAndYear['300'])) {
  for (const v of versions) bodyStyles[`${y}-300-${v}`] = Number(y) <= 2010 ? ['Sedan', 'Wagon'] : ['Sedan']
}
addCatalogCar('MOPAR', 'DODGE', 'DURANGO', 'R/T 5.7', yr(2011, 2024))
addCatalogCar('MOPAR', 'DODGE', 'DURANGO', 'SRT 392 6.4', yr(2018, 2026))
addCatalogCar('MOPAR', 'DODGE', 'DURANGO', 'SRT HellCat 6.2', [2021, 2023, 2024, 2025, 2026])
addCatalogCar('MOPAR', 'DODGE', 'CHALLENGER', 'R/T ScatPack Shaker 6.4', yr(2015, 2023))
addCatalogCar('MOPAR', 'RAM', '1500', '1500 5.7', yr(2009, 2024))
// GM — LS / LT
addCatalogCar('GM', 'CHEVROLET', 'SILVERADO 1500', '4.8 V8', yr(1999, 2013))
addCatalogCar('GM', 'CHEVROLET', 'SILVERADO 1500', '5.3 V8', yr(1999, 2024))
addCatalogCar('GM', 'CHEVROLET', 'SILVERADO 1500', '6.0 V8', yr(2001, 2006))
addCatalogCar('GM', 'CHEVROLET', 'SILVERADO 1500', '6.2 V8', [2007, 2008, ...yr(2011, 2024)])
addCatalogCar('GM', 'GMC', 'SIERRA 1500', '4.8 V8', yr(1999, 2013))
addCatalogCar('GM', 'GMC', 'SIERRA 1500', '5.3 V8', yr(1999, 2024))
addCatalogCar('GM', 'GMC', 'SIERRA 1500', '6.0 V8', yr(2001, 2006))
addCatalogCar('GM', 'GMC', 'SIERRA 1500', '6.2 V8', yr(2014, 2024))
addCatalogCar('GM', 'GMC', 'SIERRA 1500', 'Denali 6.2 V8', [2007, 2008, ...yr(2011, 2013)])
addCatalogCar('GM', 'GMC', 'SIERRA 1500', 'Denali 6.0 V8', yr(2002, 2006))
addCatalogCar('GM', 'CHEVROLET', 'TAHOE', '4.8 V8', yr(2000, 2006))
addCatalogCar('GM', 'CHEVROLET', 'TAHOE', '5.3 V8', yr(2000, 2023))
addCatalogCar('GM', 'CHEVROLET', 'TAHOE', '6.2 V8', yr(2015, 2023))
addCatalogCar('GM', 'CHEVROLET', 'TAHOE', 'LTZ 6.2 V8', [2008, 2009])
addCatalogCar('GM', 'CHEVROLET', 'SUBURBAN', '5.3 V8', yr(2000, 2023))
addCatalogCar('GM', 'CHEVROLET', 'SUBURBAN', '6.2 V8', yr(2021, 2023))
addCatalogCar('GM', 'GMC', 'YUKON', '4.8 V8', yr(2000, 2006))
addCatalogCar('GM', 'GMC', 'YUKON', '5.3 V8', yr(2000, 2023))
addCatalogCar('GM', 'GMC', 'YUKON', 'Denali 6.2 V8', yr(2007, 2023))
addCatalogCar('GM', 'CHEVROLET', 'TRAILBLAZER', 'SS 6.0 V8', yr(2006, 2009))
addCatalogCar('GM', 'CHEVROLET', 'AVALANCHE', '5.3 V8', yr(2002, 2006))
addCatalogCar('GM', 'CHEVROLET', 'AVALANCHE', '6.2 V8', yr(2011, 2013))
addCatalogCar('GM', 'CADILLAC', 'ESCALADE', '6.2 V8', yr(2007, 2023))
// FORD — modular / Coyote
addCatalogCar('FORD', 'FORD', 'F150', '5.0L V8', yr(2011, 2026))
addCatalogCar('FORD', 'FORD', 'F150', '5.4L 3V V8', yr(2008, 2010))
addCatalogCar('FORD', 'FORD', 'EXPEDITION', '5.4L 3V V8', yr(2008, 2014))
addCatalogCar('FORD', 'LINCOLN', 'NAVIGATOR', '5.4L 3V V8', yr(2008, 2014))
addCatalogCar('FORD', 'FORD', 'MUSTANG', 'Shelby GT350 5.2', yr(2015, 2020))
addCatalogCar('FORD', 'FORD', 'MUSTANG', 'Shelby GT500 5.4 SC', yr(2007, 2012))
years.sort((a, b) => a - b)

// ── RIDES QUE FALTAVAM NO CATÁLOGO (21/dez/2026) ────────────────────────────────────
// Carros de cliente que já tinham compra provada e nenhuma entrada aqui. Só entra o que
// o documento prova — ano-modelo incluído; o resto da linha de cada carro fica para
// quando um ride pedir. Tudo ACRESCENTA (push), nada sobrescreve o que os blocos de cima
// montaram: 2006 já tem o M5 E60 na BMW, 2005–2006 já têm Mustang/F150 na Ford.
//   Porsche 911 (992.1) 2024   Turbo S 3.8 TT H6 (640 hp, só PDK) — Coupe e Cabriolet;
//                              Carrera 4 GTS 3.0 TT H6 (473 hp) — Coupe, Cabriolet e
//                              Targa (o «Targa 4 GTS» é a carroceria Targa deste trim).
//   Lamborghini Huracán STO    5.2 V10 aspirado, 631 hp, tração traseira, só cupê —
//                              anos-modelo 2021–2024.
//   BMW M3 E46 2001–2006       S54 3.2 I6, 333 hp (EUA) — Coupe e Convertible.
//   Ford GT 2005–2006          5.4 V8 supercharged, 550 hp, só cupê, só manual (Ricardo).
// Cores: 911 2024 e Ford GT têm paleta (acima, junto do getAvailableColors); Huracán STO
// e M3 E46 ficam SEM lista de propósito — a paleta por ano não está conferida.
// Câmbios em lib/transmissions.ts.
// 22/dez/2026 — mais dois rides do BR (BR.786 e BR.788) sem entrada no catálogo:
//   Porsche 911 Turbo (992.1)  3.8 TT H6, 572 hp, só PDK — Coupe e Cabriolet; anos-modelo
//                              2021–2025 (o 992.2 Turbo S é 2026). Sem paleta, salvo 2024.
//   Mercedes-AMG GT (C190)     4.0 TT V8 M178 (cárter seco), transaxle DCT de 7 — anos-modelo
//                              2015–2021. Uma versão só para a linha (GT, GT S, GT C, GT R:
//                              mesmo motor). Coupe (C190) sempre; Roadster (R190) de 2017 em
//                              diante. Sem lista de cores de propósito: paleta não conferida.
addCatalogCar('PORSCHE', 'PORSCHE', '911', 'Turbo S 3.8 TT H6', [2024])
addCatalogCar('PORSCHE', 'PORSCHE', '911', 'Carrera 4 GTS 3.0 TT H6', [2024])
addCatalogCar('LAMBORGHINI', 'LAMBORGHINI', 'HURACAN', 'STO 5.2 V10', yr(2021, 2024))
addCatalogCar('BMW', 'BMW', 'M3', 'E46 3.2 I6', yr(2001, 2006))
addCatalogCar('FORD', 'FORD', 'GT', '5.4 V8 SC', [2005, 2006])
addCatalogCar('PORSCHE', 'PORSCHE', '911', 'Turbo 3.8 TT H6', yr(2021, 2025))
addCatalogCar('MERCEDES-BENZ', 'MERCEDES-BENZ', 'AMG GT', 'AMG GT 4.0 TT V8 (M178)', yr(2015, 2021))
bodyStyles['2024-911-Turbo S 3.8 TT H6'] = ['Coupe', 'Cabriolet']
bodyStyles['2024-911-Carrera 4 GTS 3.0 TT H6'] = ['Coupe', 'Cabriolet', 'Targa']
for (let y = 2021; y <= 2024; y++) bodyStyles[`${y}-HURACAN-STO 5.2 V10`] = ['Coupe']
for (let y = 2001; y <= 2006; y++) bodyStyles[`${y}-M3-E46 3.2 I6`] = ['Coupe', 'Convertible']
for (const y of [2005, 2006]) bodyStyles[`${y}-GT-5.4 V8 SC`] = ['Coupe']
for (let y = 2021; y <= 2025; y++) bodyStyles[`${y}-911-Turbo 3.8 TT H6`] = ['Coupe', 'Cabriolet']
for (let y = 2015; y <= 2021; y++) bodyStyles[`${y}-AMG GT-AMG GT 4.0 TT V8 (M178)`] = y >= 2017 ? ['Coupe', 'Roadster'] : ['Coupe']
years.sort((a, b) => a - b)
