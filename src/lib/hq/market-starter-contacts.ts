/**
 * Public company contacts for the companies on the starter projects (market-starter.ts), keyed by project ref:
 * switchboards, general or sales emails, websites and supplier registration pages, each with where it was found.
 * Company-level only. Loaded with the starter projects; after that they are edited in HQ.
 */
export interface StarterContact {
  company: string; role: "MEP" | "MAIN" | "OWNER" | "CONSULTANT";
  phone: string; email: string; website: string; vendorUrl: string; sourceUrl: string;
}

export const MARKET_STARTER_CONTACTS: Record<string, StarterContact[]> = {
  "c01": [
    { "company": "FirstFix (Fundamental Installation for Electric Work Co., Red Sea International)", "role": "MEP", "phone": "+966 9200 09569", "email": "info@firstfix-ksa.com", "website": "https://www.firstfix-ksa.com/", "vendorUrl": "https://www.firstfix-ksa.com/copy-of-contact-us", "sourceUrl": "https://www.firstfix-ksa.com/" },
    { "company": "Red Sea International (FirstFix parent)", "role": "MEP", "phone": "+966 11 411 6601", "email": "support@redsea.com.sa", "website": "https://redsea.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.redsea.com.sa/" },
    { "company": "Salini Saudi Arabia (Webuild) - Riyadh office", "role": "MAIN", "phone": "+966 11 510 1373", "email": "", "website": "https://www.webuild.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/webuild" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c02": [
    { "company": "UCC Holding (UCC Saudi / Urbacon parent, Qatar HQ)", "role": "MAIN", "phone": "+974 4429 2220", "email": "info@uccholding.com", "website": "https://www.uccholding.com/", "vendorUrl": "https://www.uccholding.com/Supplier", "sourceUrl": "https://www.uccholding.com/Contact" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c03": [
    { "company": "MAN Enterprise - KSA Branch (Riyadh)", "role": "MAIN", "phone": "+966 11 231 6022", "email": "contacts@manenterprise.com", "website": "https://www.manenterprise.com/", "vendorUrl": "", "sourceUrl": "https://www.manenterprise.com/locations" },
    { "company": "Al Majal Al Arabi Holding", "role": "MAIN", "phone": "+966 11 205 6262", "email": "", "website": "https://www.almajalholding.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/al-majal-al-arabi-holding" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c04": [
    { "company": "UCC Holding (UCC Saudi / Urbacon parent, Qatar HQ)", "role": "MAIN", "phone": "+974 4429 2220", "email": "info@uccholding.com", "website": "https://www.uccholding.com/", "vendorUrl": "https://www.uccholding.com/Supplier", "sourceUrl": "https://www.uccholding.com/Contact" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c05": [
    { "company": "Hassan Allam Construction Saudi (Riyadh)", "role": "MAIN", "phone": "", "email": "info@hassanallam.com", "website": "https://www.hassanallam.com/", "vendorUrl": "", "sourceUrl": "https://www.hassanallam.com/contact-us" },
    { "company": "UCC Holding (UCC Saudi / Urbacon parent, Qatar HQ)", "role": "MAIN", "phone": "+974 4429 2220", "email": "info@uccholding.com", "website": "https://www.uccholding.com/", "vendorUrl": "https://www.uccholding.com/Supplier", "sourceUrl": "https://www.uccholding.com/Contact" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c06": [
    { "company": "Saudi Constructioneers Ltd (SAUDICO)", "role": "MAIN", "phone": "+966 11 476 5555", "email": "", "website": "https://www.saudico.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/saudi-constructioneers-limited" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c07": [
    { "company": "Hassan Allam Construction Saudi (Riyadh)", "role": "MAIN", "phone": "", "email": "info@hassanallam.com", "website": "https://www.hassanallam.com/", "vendorUrl": "", "sourceUrl": "https://www.hassanallam.com/contact-us" },
    { "company": "Albawani", "role": "MAIN", "phone": "+966 920033155", "email": "info@albawani.com", "website": "https://albawani.com/", "vendorUrl": "https://s1.ksaprv.cloud.ariba.com/Sourcing/Main/ad/selfRegistration?realm=albawani", "sourceUrl": "https://albawani.com/contact-us/" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
    { "company": "Godwin Austen Johnson", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.godwinaustenjohnson.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c08": [
    { "company": "Al-Rashid Trading & Contracting Co. (RTCC)", "role": "MAIN", "phone": "", "email": "", "website": "http://www.rtcc.com.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c09": [
    { "company": "Saudi Arabian Trading & Construction Co. (SATCO)", "role": "MAIN", "phone": "+966 11 293 7555", "email": "", "website": "https://www.satcosa.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/saudi-arabian-trading-and-construction-company" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "c10": [
    { "company": "China Harbour Engineering Co. (CHEC) - Saudi office, Al Khobar", "role": "MAIN", "phone": "+966 13 896 9803", "email": "", "website": "https://www.chec.bj.cn/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/china-harbour-engineering-company" },
    { "company": "Diriyah Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.diriyahcompany.sa/", "vendorUrl": "https://dgda.sourcing.ksaprv.cloud.ariba.com/ad/selfRegistration", "sourceUrl": "" },
    { "company": "HKS Architects", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.hksinc.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c11": [
    { "company": "Bin Omairah Company for Contracting", "role": "MAIN", "phone": "+966 11 453 6062", "email": "info@binomairah.com", "website": "https://binomairah.com/", "vendorUrl": "", "sourceUrl": "https://binomairah.com/en/contact-us" },
    { "company": "Dar Al Arkan", "role": "OWNER", "phone": "+966 800 123 3333", "email": "info@alarkan.com", "website": "https://www.daralarkan.com/", "vendorUrl": "", "sourceUrl": "https://www.daralarkan.com/" },
  ],
  "c12": [
    { "company": "Taj Dhabi (Trojan Construction Group)", "role": "MAIN", "phone": "+966 11 456 5630", "email": "", "website": "https://tajdhabi.com/", "vendorUrl": "https://procurement.trojanholding.ae/", "sourceUrl": "https://www.tajdhabi.com/" },
    { "company": "Qiddiya Investment Company", "role": "OWNER", "phone": "", "email": "sbn-support@qiddiya.com", "website": "https://www.qiddiya.com/", "vendorUrl": "", "sourceUrl": "https://support.ariba.com/item/view/213955" },
  ],
  "c13": [
    { "company": "China State Construction Engineering Corp. (Middle East)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.chinaconstruction.ae/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Qiddiya Investment Company", "role": "OWNER", "phone": "", "email": "sbn-support@qiddiya.com", "website": "https://www.qiddiya.com/", "vendorUrl": "", "sourceUrl": "https://support.ariba.com/item/view/213955" },
  ],
  "c14": [
    { "company": "Metallurgical Corporation of China (MCC)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.mccchina.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Qiddiya Investment Company", "role": "OWNER", "phone": "", "email": "sbn-support@qiddiya.com", "website": "https://www.qiddiya.com/", "vendorUrl": "", "sourceUrl": "https://support.ariba.com/item/view/213955" },
    { "company": "Populous (Riyadh office)", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://populous.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Thornton Tomasetti", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.thorntontomasetti.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c15": [
    { "company": "Elegancia Arabia (Estithmar Holding)", "role": "MEP", "phone": "+974 4429 2200", "email": "info@estithmarholding.com", "website": "https://elegancia-arabia.com/", "vendorUrl": "", "sourceUrl": "https://estithmarholding.com/Contact" },
    { "company": "FCC Construccion", "role": "MAIN", "phone": "", "email": "", "website": "https://www.fcc.es/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Nesma & Partners", "role": "MAIN", "phone": "+966 13 851 9000", "email": "info@nesmapartners.com", "website": "https://nesmapartners.com/", "vendorUrl": "https://nesmapartners.com/en/vendors", "sourceUrl": "https://nesmapartners.com/en/contact-us" },
    { "company": "Qiddiya Investment Company", "role": "OWNER", "phone": "", "email": "sbn-support@qiddiya.com", "website": "https://www.qiddiya.com/", "vendorUrl": "", "sourceUrl": "https://support.ariba.com/item/view/213955" },
    { "company": "Populous (Riyadh office)", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://populous.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c16": [
    { "company": "Al-Ayuni Investment & Contracting", "role": "MAIN", "phone": "+966 11 240 5000", "email": "info@alayuni.com", "website": "https://al-ayuni.com/", "vendorUrl": "https://al-ayuni.com/", "sourceUrl": "http://al-ayuni.com/" },
    { "company": "Qiddiya Investment Company", "role": "OWNER", "phone": "", "email": "sbn-support@qiddiya.com", "website": "https://www.qiddiya.com/", "vendorUrl": "", "sourceUrl": "https://support.ariba.com/item/view/213955" },
    { "company": "Dar Al-Handasah (Shair & Partners)", "role": "CONSULTANT", "phone": "+966 11 201 3001", "email": "info@dar.com", "website": "https://www.dar.com/", "vendorUrl": "", "sourceUrl": "https://www.decypha.com/en/company-list/Dar-Al-Handasah-Co-for-Design-and-Technical-C" },
    { "company": "Jacobs (KSA)", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.jacobs.com/jacobs-ksa", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c17": [
    { "company": "Qiddiya Investment Company", "role": "OWNER", "phone": "", "email": "sbn-support@qiddiya.com", "website": "https://www.qiddiya.com/", "vendorUrl": "", "sourceUrl": "https://support.ariba.com/item/view/213955" },
  ],
  "c18": [
    { "company": "China Civil Engineering Construction Corp. (CCECC)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.ccecc.com.cn/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Mofarreh Marzouq Al Harbi & Partners Co.", "role": "MAIN", "phone": "+966 13 842 8322", "email": "", "website": "https://www.harbico.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/mofarreh-marzouq-al-harbi-partners-company" },
    { "company": "King Salman International Airport Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://www.ksia.sa/", "vendorUrl": "https://tendering.riyadhairports.com/web/login.shtml", "sourceUrl": "" },
    { "company": "Bechtel", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.bechtel.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c19": [
    { "company": "Al-Rashid Trading & Contracting Co. (RTCC)", "role": "MAIN", "phone": "", "email": "", "website": "http://www.rtcc.com.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "IC Ictas (HQ Istanbul)", "role": "MAIN", "phone": "+90 212 338 71 00", "email": "", "website": "https://www.ictas.com.tr/", "vendorUrl": "", "sourceUrl": "https://www.ictas.com.tr/en/contact" },
    { "company": "King Salman International Airport Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://www.ksia.sa/", "vendorUrl": "https://tendering.riyadhairports.com/web/login.shtml", "sourceUrl": "" },
  ],
  "c20": [
    { "company": "Expo 2030 Riyadh Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.expo2030riyadh.sa/", "vendorUrl": "https://iafjkf.fa.ocs.oraclecloud.com/fscmUI/redwood/supplier-registration/register-supplier/register-supplier-verification?id=TpHz%2F8flS%2Bl6fLlFaR7tb6NvJbQd3yhJwxtDcfTpQDPGSlCPZ2fPBsyKRA%3D%3D", "sourceUrl": "" },
  ],
  "c21": [
    { "company": "Expo 2030 Riyadh Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.expo2030riyadh.sa/", "vendorUrl": "https://iafjkf.fa.ocs.oraclecloud.com/fscmUI/redwood/supplier-registration/register-supplier/register-supplier-verification?id=TpHz%2F8flS%2Bl6fLlFaR7tb6NvJbQd3yhJwxtDcfTpQDPGSlCPZ2fPBsyKRA%3D%3D", "sourceUrl": "" },
  ],
  "c22": [
    { "company": "Expo 2030 Riyadh Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.expo2030riyadh.sa/", "vendorUrl": "https://iafjkf.fa.ocs.oraclecloud.com/fscmUI/redwood/supplier-registration/register-supplier/register-supplier-verification?id=TpHz%2F8flS%2Bl6fLlFaR7tb6NvJbQd3yhJwxtDcfTpQDPGSlCPZ2fPBsyKRA%3D%3D", "sourceUrl": "" },
  ],
  "c23": [
    { "company": "Nesma & Partners", "role": "MAIN", "phone": "+966 13 851 9000", "email": "info@nesmapartners.com", "website": "https://nesmapartners.com/", "vendorUrl": "https://nesmapartners.com/en/vendors", "sourceUrl": "https://nesmapartners.com/en/contact-us" },
    { "company": "Al Yamama Company for Trading & Contracting", "role": "MAIN", "phone": "+966 13 826 6444", "email": "", "website": "https://www.yc.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/al-yamama-company" },
    { "company": "Expo 2030 Riyadh Company", "role": "OWNER", "phone": "", "email": "", "website": "https://www.expo2030riyadh.sa/", "vendorUrl": "https://iafjkf.fa.ocs.oraclecloud.com/fscmUI/redwood/supplier-registration/register-supplier/register-supplier-verification?id=TpHz%2F8flS%2Bl6fLlFaR7tb6NvJbQd3yhJwxtDcfTpQDPGSlCPZ2fPBsyKRA%3D%3D", "sourceUrl": "" },
  ],
  "c24": [
    { "company": "China Harbour Engineering Co. (CHEC) - Saudi office, Al Khobar", "role": "MAIN", "phone": "+966 13 896 9803", "email": "", "website": "https://www.chec.bj.cn/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/china-harbour-engineering-company" },
    { "company": "New Murabba Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://newmurabba.com/", "vendorUrl": "https://newmurabba.com/en/vendors", "sourceUrl": "" },
    { "company": "AECOM Arabia", "role": "CONSULTANT", "phone": "+966 11 218 0099", "email": "", "website": "https://aecom.com/sa/", "vendorUrl": "", "sourceUrl": "https://xenel.com/aecom-arabia" },
    { "company": "Jacobs (KSA)", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.jacobs.com/jacobs-ksa", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Parsons (Riyadh RHQ)", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.parsons.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c25": [
    { "company": "Sports Boulevard Foundation", "role": "OWNER", "phone": "", "email": "", "website": "https://www.sportsboulevard.sa/", "vendorUrl": "https://www.sportsboulevard.sa/en/register-now", "sourceUrl": "" },
  ],
  "c26": [
    { "company": "King Salman Park Foundation", "role": "OWNER", "phone": "", "email": "", "website": "https://kingsalmanpark.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Retal Urban Development", "role": "OWNER", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
  ],
  "c27": [
    { "company": "Hassan Allam Construction Saudi (Riyadh)", "role": "MAIN", "phone": "", "email": "info@hassanallam.com", "website": "https://www.hassanallam.com/", "vendorUrl": "", "sourceUrl": "https://www.hassanallam.com/contact-us" },
    { "company": "Sterling and Wilson", "role": "MAIN", "phone": "", "email": "", "website": "https://www.sterlingandwilson.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Humain", "role": "OWNER", "phone": "", "email": "", "website": "https://www.humain.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Center3 (stc)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.center3.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c28": [
    { "company": "Al Yamama Company for Trading & Contracting", "role": "MAIN", "phone": "+966 13 826 6444", "email": "", "website": "https://www.yc.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/al-yamama-company" },
    { "company": "Humain", "role": "OWNER", "phone": "", "email": "", "website": "https://www.humain.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Hatch", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.hatch.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Egis", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.egis-group.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "JLL Saudi Arabia", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.jll.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c29": [
    { "company": "Albawani", "role": "MAIN", "phone": "+966 920033155", "email": "info@albawani.com", "website": "https://albawani.com/", "vendorUrl": "https://s1.ksaprv.cloud.ariba.com/Sourcing/Main/ad/selfRegistration?realm=albawani", "sourceUrl": "https://albawani.com/contact-us/" },
    { "company": "Saudi Data & AI Authority (SDAIA)", "role": "OWNER", "phone": "", "email": "", "website": "https://sdaia.gov.sa/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c30": [
    { "company": "Specialized Medical Company (SMC Healthcare)", "role": "OWNER", "phone": "+966 11 434 3800", "email": "info@smc.com.sa", "website": "https://www.smc.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.smc.com.sa/" },
  ],
  "c31": [
    { "company": "BEC Arabia Contracting", "role": "MEP", "phone": "+966 11 216 6633", "email": "info@becarabia.com", "website": "https://www.becarabia.com/", "vendorUrl": "https://www.becarabia.com/vendors-registration", "sourceUrl": "https://www.becarabia.com/" },
    { "company": "National Medical Care Co. (Care)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.care.med.sa/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "c32": [
    { "company": "National Company for Learning and Education (NCLE)", "role": "OWNER", "phone": "+966 11 221 9999", "email": "info@edu.com.sa", "website": "https://edu.com.sa/", "vendorUrl": "", "sourceUrl": "https://edu.com.sa/en/contact-us/" },
  ],
  "c33": [
    { "company": "Al Saad General Contracting (Jeddah HQ)", "role": "MAIN", "phone": "+966 12 683 0306", "email": "vendordevelopment@alsaad.com.sa", "website": "https://www.alsaad.com.sa/", "vendorUrl": "https://www.alsaad.com.sa/#vendors", "sourceUrl": "https://www.alsaad.com.sa/" },
    { "company": "Taiba Investments", "role": "OWNER", "phone": "+966 11 481 6666", "email": "", "website": "https://www.taiba.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.taiba.com.sa/" },
  ],
  "c34": [
    { "company": "Salini Saudi Arabia (Webuild) - Riyadh office", "role": "MAIN", "phone": "+966 11 510 1373", "email": "", "website": "https://www.webuild.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/webuild" },
    { "company": "Larsen & Toubro (Saudi Arabia)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.larsentoubro.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Nesma & Partners", "role": "MAIN", "phone": "+966 13 851 9000", "email": "info@nesmapartners.com", "website": "https://nesmapartners.com/", "vendorUrl": "https://nesmapartners.com/en/vendors", "sourceUrl": "https://nesmapartners.com/en/contact-us" },
    { "company": "Alstom", "role": "MAIN", "phone": "", "email": "", "website": "https://www.alstom.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Royal Commission for Riyadh City", "role": "OWNER", "phone": "+966 19998", "email": "info@rcrc.gov.sa", "website": "https://www.rcrc.gov.sa/", "vendorUrl": "https://www.rcrc.gov.sa/en/about-entity/competitions-and-procurement/", "sourceUrl": "https://www.rcrc.gov.sa/en/contact-us" },
  ],
  "c35": [
    { "company": "MODON (Saudi Authority for Industrial Cities)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.modon.gov.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Jindal Saw (corporate HQ, New Delhi)", "role": "OWNER", "phone": "+91 11 4146 2333", "email": "", "website": "https://jindalsaw.com/", "vendorUrl": "", "sourceUrl": "https://jindalsaw.com/contact-us/" },
    { "company": "STADA", "role": "OWNER", "phone": "", "email": "", "website": "https://www.stada.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e01": [
    { "company": "Prince Mohammad Bin Fahd University", "role": "OWNER", "phone": "+966 13 849 8880", "email": "", "website": "https://www.pmu.edu.sa/", "vendorUrl": "", "sourceUrl": "https://www.unirank.org/sa/uni/%D8%AC%D8%A7%D9%85%D8%B9%D8%A9-%D8%A7%D9%84%D8%A3%D9%85%D9%8A%D8%B1-%D9%85%D8%AD%D9%85%D8%AF-%D8%A8%D9%86-%D9%81%D9%87%D8%AF/" },
  ],
  "e02": [
    { "company": "BEC Arabia Contracting", "role": "MEP", "phone": "+966 11 216 6633", "email": "info@becarabia.com", "website": "https://www.becarabia.com/", "vendorUrl": "https://www.becarabia.com/vendors-registration", "sourceUrl": "https://www.becarabia.com/" },
    { "company": "Almoosa Health Company", "role": "OWNER", "phone": "+966 920022920", "email": "", "website": "https://almoosahealthgroup.org/", "vendorUrl": "", "sourceUrl": "https://almoosahealthgroup.org/en/frequently-asked-questions/" },
    { "company": "Dar Al-Handasah (Dar)", "role": "CONSULTANT", "phone": "+966 11 201 3001", "email": "info@dar.com", "website": "https://www.dar.com/", "vendorUrl": "", "sourceUrl": "https://www.decypha.com/en/company-list/Dar-Al-Handasah-Co-for-Design-and-Technical-Consultation-Ltd--Shaer---Partners-205344" },
    { "company": "Perkins&Will", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://perkinswill.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e03": [
    { "company": "Masah Specialized Construction Co.", "role": "MAIN", "phone": "+966 11 216 7854", "email": "", "website": "", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/masah-specialized-construction" },
    { "company": "Almoosa Health Company", "role": "OWNER", "phone": "+966 920022920", "email": "", "website": "https://almoosahealthgroup.org/", "vendorUrl": "", "sourceUrl": "https://almoosahealthgroup.org/en/frequently-asked-questions/" },
  ],
  "e04": [
    { "company": "Dr Sulaiman Al Habib Medical Services Group", "role": "OWNER", "phone": "", "email": "", "website": "https://hmg.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e05": [
    { "company": "Lynx Contracting", "role": "MAIN", "phone": "+966 11 829 5800", "email": "contact@lynxcontracting.com", "website": "https://lynxcontracting.com/", "vendorUrl": "", "sourceUrl": "https://lynxcontracting.com/contact-us/" },
    { "company": "Arabian Centres Co. (Cenomi Centers)", "role": "OWNER", "phone": "+966 920000262", "email": "", "website": "https://centers.cenomi.com/", "vendorUrl": "", "sourceUrl": "https://centers.cenomi.com/sa-en/contact-us/" },
  ],
  "e06": [
    { "company": "Ansab General Contracting", "role": "MAIN", "phone": "+966 13 893 7999", "email": "info@ansab.com.sa", "website": "https://ansab.com.sa/", "vendorUrl": "", "sourceUrl": "https://ansab.com.sa/ar/contact/" },
    { "company": "Al-Ojaimi Contracting (Mohammad Al Ojaimi Group)", "role": "MAIN", "phone": "+966 13 822 1800", "email": "", "website": "https://alojaimi.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/companies/mohammad-al-ojaimi-group" },
    { "company": "Omrania", "role": "CONSULTANT", "phone": "+966 11 292 2260", "email": "", "website": "https://omrania.com/", "vendorUrl": "", "sourceUrl": "https://www.eyeofriyadh.com/directory/details/5074_omrania" },
  ],
  "e07": [
    { "company": "AlKifah Contracting Co.", "role": "MAIN", "phone": "+966 13 845 9502", "email": "", "website": "https://kcc.com.sa/", "vendorUrl": "", "sourceUrl": "https://kcc.com.sa/contact-us/" },
    { "company": "Ahmadiah Contracting & Trading Co. (Kuwait HQ)", "role": "MAIN", "phone": "+965 2226 6222", "email": "actc@ahmadiah.com", "website": "https://www.ahmadiah.com/", "vendorUrl": "", "sourceUrl": "https://ahmadiah.com/pdf/BRIEF%20PROFILE%20OF%20THE%20COMPANY.pdf" },
    { "company": "Shomoul Holding", "role": "OWNER", "phone": "", "email": "", "website": "https://www.shomoul.com.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Pace (Pan Arab Consulting Engineers)", "role": "CONSULTANT", "phone": "", "email": "info@pace-me.com", "website": "https://www.pace-me.com/", "vendorUrl": "", "sourceUrl": "https://infrastructurekuwait.iqpc.com/sponsors/pace" },
  ],
  "e08": [
    { "company": "Building Construction Co. (BCC) - via parent Retal Urban Development", "role": "MAIN", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
    { "company": "Retal Urban Development", "role": "OWNER", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
  ],
  "e09": [
    { "company": "Retal Urban Development", "role": "OWNER", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
    { "company": "National Housing Company (NHC)", "role": "OWNER", "phone": "", "email": "vmp@nhc.sa", "website": "https://nhc.sa/", "vendorUrl": "https://nhc.sa/en/procurement-gate/registration/", "sourceUrl": "https://nhc.sa/en/procurement-gate" },
  ],
  "e10": [
    { "company": "Masah Specialized Construction Co.", "role": "MAIN", "phone": "+966 11 216 7854", "email": "", "website": "", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/masah-specialized-construction" },
    { "company": "Ajdan Real Estate Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://www.ajdan.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e11": [
    { "company": "Tourism Development Fund", "role": "OWNER", "phone": "", "email": "", "website": "https://www.tdf.gov.sa/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e12": [
    { "company": "Kortech (Hassan Allam Holding)", "role": "MEP", "phone": "", "email": "info@hassanallam.com", "website": "https://hassanallam.com/", "vendorUrl": "", "sourceUrl": "https://hassanallam.com/contact-us" },
    { "company": "Saudi Binladin Group", "role": "MAIN", "phone": "+966 12 664 3033", "email": "info@sbg.com.sa", "website": "https://www.sbg.com.sa/", "vendorUrl": "https://www.sbg.com.sa/en/vendor-registration/", "sourceUrl": "https://www.zawya.com/en/projects/construction/kingdom-holding-says-jeddah-tower-structure-reaches-74th-level-tfv008aq" },
    { "company": "Saudi Entertainment Ventures (Seven)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.seven.sa/", "vendorUrl": "https://www.seven.sa/commercial", "sourceUrl": "" },
  ],
  "e13": [
    { "company": "Saudi Entertainment Ventures (Seven)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.seven.sa/", "vendorUrl": "https://www.seven.sa/commercial", "sourceUrl": "" },
  ],
  "e14": [
    { "company": "Alfanar Projects", "role": "MAIN", "phone": "+966 920006111", "email": "", "website": "https://alfanarprojects.com/", "vendorUrl": "https://alfanarprojects.com/en-us/vendor/", "sourceUrl": "https://alfanarprojects.com/en-us/contact-us/" },
    { "company": "Saudi Entertainment Ventures (Seven)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.seven.sa/", "vendorUrl": "https://www.seven.sa/commercial", "sourceUrl": "" },
  ],
  "e15": [
    { "company": "Ministry of Municipalities & Housing", "role": "OWNER", "phone": "", "email": "", "website": "https://momah.gov.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "National Center for Privatization & PPP (NCP)", "role": "OWNER", "phone": "+966 11 835 2354", "email": "dmo@ncp.gov.sa", "website": "https://www.ncp.gov.sa/", "vendorUrl": "", "sourceUrl": "https://www.dgmarket.com.au/buyerShow?id=7823510" },
  ],
  "e16": [
    { "company": "China State Construction Engineering Corp. (KSA Branch)", "role": "MAIN", "phone": "", "email": "", "website": "https://english.cscec.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Ministry of Municipalities & Housing", "role": "OWNER", "phone": "", "email": "", "website": "https://momah.gov.sa/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e17": [
    { "company": "Building Construction Co. (BCC) - via parent Retal Urban Development", "role": "MAIN", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
    { "company": "ROSHN Group", "role": "OWNER", "phone": "", "email": "vrm@roshn.sa", "website": "https://www.roshn.sa/", "vendorUrl": "https://register.roshn.sa/en/opportunities", "sourceUrl": "https://www.roshn.sa/assets/roshn/reports/Terms_Conditions.pdf" },
  ],
  "e18": [
    { "company": "China Harbour Engineering Co. (CHEC Arabia)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.chec.bj.cn/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "ROSHN Group", "role": "OWNER", "phone": "", "email": "vrm@roshn.sa", "website": "https://www.roshn.sa/", "vendorUrl": "https://register.roshn.sa/en/opportunities", "sourceUrl": "https://www.roshn.sa/assets/roshn/reports/Terms_Conditions.pdf" },
  ],
  "e19": [
    { "company": "Building Construction Co. (BCC) - via parent Retal Urban Development", "role": "MAIN", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
    { "company": "Retal Urban Development", "role": "OWNER", "phone": "+966 13 807 1777", "email": "", "website": "https://www.retal.com.sa/", "vendorUrl": "https://www.retal.com.sa/suppliers", "sourceUrl": "https://www.retal.com.sa/" },
  ],
  "e21": [
    { "company": "Dammam Airports Co. (DACO) - Procurement", "role": "OWNER", "phone": "+966 13 668 9217", "email": "proc-register@daco.sa", "website": "https://daco.sa/", "vendorUrl": "", "sourceUrl": "https://daco.sa/?p=7841" },
    { "company": "WSP", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.wsp.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e22": [
    { "company": "Alkhorayef Water & Power Technologies", "role": "MAIN", "phone": "+966 11 400 0612", "email": "", "website": "https://www.awpt.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.argaam.com/en/tadawul/tasi/awpt/profile" },
    { "company": "Dammam Airports Co. (DACO) - Procurement", "role": "OWNER", "phone": "+966 13 668 9217", "email": "proc-register@daco.sa", "website": "https://daco.sa/", "vendorUrl": "", "sourceUrl": "https://daco.sa/?p=7841" },
  ],
  "e23": [
    { "company": "Samsung E&A Saudi Arabia", "role": "MAIN", "phone": "+966 13 848 8230", "email": "", "website": "https://saudi.samsungena.com/", "vendorUrl": "", "sourceUrl": "https://samsungena.com/en/about-us/global-office" },
    { "company": "SABIC Agri-Nutrients", "role": "OWNER", "phone": "+966 13 340 6618", "email": "", "website": "https://www.sabic-agrinutrients.com/", "vendorUrl": "https://supplier.sabic.com/RegisterSABICSupplier.aspx", "sourceUrl": "https://www.eyeofriyadh.com/directory/details/2951_sabic-agri-nutrients" },
    { "company": "NextChem (Stamicarbon)", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.stamicarbon.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "KBR", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.kbr.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e24": [
    { "company": "SABIC Agri-Nutrients", "role": "OWNER", "phone": "+966 13 340 6618", "email": "", "website": "https://www.sabic-agrinutrients.com/", "vendorUrl": "https://supplier.sabic.com/RegisterSABICSupplier.aspx", "sourceUrl": "https://www.eyeofriyadh.com/directory/details/2951_sabic-agri-nutrients" },
  ],
  "e25": [
    { "company": "SATORP", "role": "OWNER", "phone": "+966 13 343 4563", "email": "", "website": "https://www.satorp.com/", "vendorUrl": "", "sourceUrl": "https://www.edarabia.com/saudi-aramco-total-refining-petrochemical-company-al-jubail-saudi-arabia/" },
    { "company": "Saudi Aramco", "role": "OWNER", "phone": "+966 13 872 0115", "email": "", "website": "https://www.aramco.com/", "vendorUrl": "http://aramco-e-marketplace.sourcing.mn2.ariba.com/ad/selfRegistration", "sourceUrl": "https://www.aramco.com/en/workingwithus/suppliers/become-a-supplier" },
  ],
  "e26": [
    { "company": "Orascom Construction", "role": "MAIN", "phone": "", "email": "", "website": "https://orascom.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Marafiq", "role": "OWNER", "phone": "+966 920020084", "email": "vendorregistration@marafiq.com.sa", "website": "https://marafiq.com.sa/", "vendorUrl": "http://marafiq.supplier.ksaprv.cloud.ariba.com/ad/selfRegistration/_c_/C2", "sourceUrl": "https://marafiq.com.sa/en/partnering-with-us/suppliers/registration-of-suppliers/" },
    { "company": "Veolia Water Technologies Middle East", "role": "OWNER", "phone": "", "email": "", "website": "https://www.middle-east.veoliawatertechnologies.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Lamar Holding", "role": "OWNER", "phone": "", "email": "", "website": "https://lamar-holding.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e27": [
    { "company": "SASREF (Aramco Jubail Refinery)", "role": "OWNER", "phone": "+966 13 357 2000", "email": "supplierhelpdesk@sasref.com.sa", "website": "https://sasref.com.sa/", "vendorUrl": "https://s1.ksaprv.cloud.ariba.com/Sourcing/Main/ad/selfRegistration?realm=sasref", "sourceUrl": "https://sasref.com.sa/supplier-portal.html" },
    { "company": "Samsung E&A Saudi Arabia", "role": "CONSULTANT", "phone": "+966 13 848 8230", "email": "", "website": "https://saudi.samsungena.com/", "vendorUrl": "", "sourceUrl": "https://samsungena.com/en/about-us/global-office" },
  ],
  "e28": [
    { "company": "SABIC (parent of Petrokemya)", "role": "OWNER", "phone": "+966 11 225 8000", "email": "info@sabic.com", "website": "https://www.sabic.com/", "vendorUrl": "https://supplier.sabic.com/RegisterSABICSupplier.aspx", "sourceUrl": "https://supplier.sabic.com/RegisterSABICSupplier.aspx" },
    { "company": "Siemens Energy Saudi Arabia", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.siemens-energy.com/sa/en/home.html", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e29": [
    { "company": "China TianChen Engineering Corp. (TCC)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.china-tcc.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e30": [
    { "company": "Saudi Global Ports", "role": "MAIN", "phone": "+966 13 510 3832", "email": "sgpc-contactus@globalpsa.com", "website": "https://www.saudiglobalports.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.saudiglobalports.com.sa/MyUpload/SGP-Website_Privacy_Notice.pdf" },
    { "company": "Saudi Ports Authority (Mawani)", "role": "OWNER", "phone": "+966 199003", "email": "mawanicare@mawani.gov.sa", "website": "https://mawani.gov.sa/", "vendorUrl": "", "sourceUrl": "https://5cwww.alriyadhdaily.com/article/1f25839bc9714e92af97f60f5f9120fd" },
  ],
  "e31": [
    { "company": "Saudi Ports Authority (Mawani)", "role": "OWNER", "phone": "+966 199003", "email": "mawanicare@mawani.gov.sa", "website": "https://mawani.gov.sa/", "vendorUrl": "", "sourceUrl": "https://5cwww.alriyadhdaily.com/article/1f25839bc9714e92af97f60f5f9120fd" },
  ],
  "e32": [
    { "company": "Emar Al-Janoub for Contracting", "role": "MAIN", "phone": "+966 17 529 6661", "email": "", "website": "", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/emar-al-janoub-for-contracting" },
    { "company": "Saudi Water Authority", "role": "OWNER", "phone": "", "email": "", "website": "https://www.swa.gov.sa/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e33": [
    { "company": "Samsung E&A Saudi Arabia", "role": "MAIN", "phone": "+966 13 848 8230", "email": "", "website": "https://saudi.samsungena.com/", "vendorUrl": "", "sourceUrl": "https://samsungena.com/en/about-us/global-office" },
    { "company": "Almar Water Solutions (Saudi office)", "role": "MAIN", "phone": "+966 12 693 0000", "email": "saudi@almarwater.com", "website": "https://almarwater.com/", "vendorUrl": "", "sourceUrl": "https://almarwater.com/contact" },
    { "company": "AlJomaih Holding", "role": "MAIN", "phone": "+966 11 478 8811", "email": "", "website": "https://www.aljomaih.com/", "vendorUrl": "", "sourceUrl": "https://prospeo.io/c/al-jomaih-holding" },
    { "company": "Saudi Aramco", "role": "OWNER", "phone": "+966 13 872 0115", "email": "", "website": "https://www.aramco.com/", "vendorUrl": "http://aramco-e-marketplace.sourcing.mn2.ariba.com/ad/selfRegistration", "sourceUrl": "https://www.aramco.com/en/workingwithus/suppliers/become-a-supplier" },
  ],
  "e34": [
    { "company": "Larsen & Toubro (L&T Energy Hydrocarbon)", "role": "MAIN", "phone": "", "email": "", "website": "https://www.larsentoubro.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Saudi Aramco", "role": "OWNER", "phone": "+966 13 872 0115", "email": "", "website": "https://www.aramco.com/", "vendorUrl": "http://aramco-e-marketplace.sourcing.mn2.ariba.com/ad/selfRegistration", "sourceUrl": "https://www.aramco.com/en/workingwithus/suppliers/become-a-supplier" },
    { "company": "Wood", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.woodplc.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "e36": [
    { "company": "National Water Company (NWC)", "role": "OWNER", "phone": "+966 8004411110", "email": "s-registration@nwc.com.sa", "website": "https://www.nwc.com.sa/", "vendorUrl": "https://isupplier.nwc.com.sa/", "sourceUrl": "https://www.nwc.com.sa/AR/BusinessSector/VendorsRelationships/Pages/default.aspx" },
  ],
  "w01": [
    { "company": "Dar Global", "role": "OWNER", "phone": "", "email": "", "website": "https://www.darglobal.co.uk/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "w02": [
    { "company": "Arabian Construction Company", "role": "MAIN", "phone": "+966 12 616 5888", "email": "enquiry@accgroup.com", "website": "https://accgroup.com/", "vendorUrl": "", "sourceUrl": "https://accgroup.com/contact" },
    { "company": "Dar Global", "role": "OWNER", "phone": "", "email": "", "website": "https://www.darglobal.co.uk/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "w03": [
    { "company": "MOBCO Group", "role": "MAIN", "phone": "+966 11 293 5966", "email": "info.ksa@mobco-group.com", "website": "https://mobco-group.com/", "vendorUrl": "", "sourceUrl": "https://www.eyeofriyadh.com/directory/details/6652_mobco-group" },
    { "company": "Saudi Real Estate Co. (Al Akaria)", "role": "OWNER", "phone": "+966 92 000 3938", "email": "info@al-akaria.com", "website": "https://www.al-akaria.com/", "vendorUrl": "https://s1.ksaprv.cloud.ariba.com/Sourcing/Main/ad/selfRegistration?realm=744318793", "sourceUrl": "https://www.al-akaria.com/en/contact/" },
  ],
  "w04": [
    { "company": "Saudi Binladin Group", "role": "MAIN", "phone": "+966 12 664 3033", "email": "info@sbg.com.sa", "website": "https://www.sbg.com.sa/", "vendorUrl": "https://www.sbg.com.sa/en/vendor-registration/", "sourceUrl": "https://www.zawya.com/en/projects/construction/kingdom-holding-says-jeddah-tower-structure-reaches-74th-level-tfv008aq" },
    { "company": "Jeddah Economic Company", "role": "OWNER", "phone": "+966 12 654 9535", "email": "", "website": "https://jec.sa/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/jeddah-economic-company" },
    { "company": "Thornton Tomasetti", "role": "CONSULTANT", "phone": "+971 4 278 9696", "email": "", "website": "https://www.thorntontomasetti.com/", "vendorUrl": "", "sourceUrl": "https://www.thorntontomasetti.com/location/dubai" },
    { "company": "Adrian Smith + Gordon Gill Architecture", "role": "CONSULTANT", "phone": "+1 312 920 1888", "email": "", "website": "https://smithgill.com/", "vendorUrl": "", "sourceUrl": "https://smithgill.com/contact/" },
  ],
  "w05": [
    { "company": "FirstFix (Red Sea International)", "role": "MEP", "phone": "+966 13 361 3451", "email": "info@redseainternational.com", "website": "https://redseaintl.com/", "vendorUrl": "", "sourceUrl": "https://www.zawya.com/en/projects/construction/red-sea-international-unit-wins-30mln-epc-contract-for-jeddah-central-project-xl04gymk" },
  ],
  "w06": [
    { "company": "Advanced Horizons Contracting Co.", "role": "MAIN", "phone": "+966 12 665 5000", "email": "", "website": "", "vendorUrl": "", "sourceUrl": "https://prospeo.io/c/advanced-horizons-contracting-company-revenue" },
    { "company": "Fakeeh Care Group", "role": "OWNER", "phone": "+966 9200 12777", "email": "", "website": "https://en.fakeeh.care/", "vendorUrl": "", "sourceUrl": "https://en.fakeeh.care/" },
  ],
  "w07": [
    { "company": "CCE (Contracting & Construction Enterprises Co.)", "role": "MAIN", "phone": "+966 11 416 1122", "email": "", "website": "https://ccesaudi.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/cce" },
    { "company": "SAL Saudi Logistics Services Co.", "role": "OWNER", "phone": "+966 920 011 725", "email": "customercare@sal.sa", "website": "https://sal.sa/", "vendorUrl": "", "sourceUrl": "https://sal.sa/contact" },
  ],
  "w08": [
    { "company": "Jeddah Airports Company (Jedco)", "role": "OWNER", "phone": "", "email": "", "website": "https://www.kaia.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Surbana Jurong", "role": "CONSULTANT", "phone": "+65 6248 1288", "email": "", "website": "https://sjgroup.com/", "vendorUrl": "", "sourceUrl": "https://sjgroup.com/connect/" },
  ],
  "w09": [
    { "company": "ROSHN Group", "role": "OWNER", "phone": "", "email": "vrm@roshn.sa", "website": "https://www.roshn.sa/", "vendorUrl": "https://register.roshn.sa/en/opportunities", "sourceUrl": "https://www.roshn.sa/assets/roshn/reports/Terms_Conditions.pdf" },
    { "company": "Jacobs", "role": "CONSULTANT", "phone": "+1 214 638 0145", "email": "", "website": "https://www.jacobs.com/jacobs-ksa", "vendorUrl": "https://www.jacobs.com/suppliers", "sourceUrl": "https://www.jacobs.com/contact" },
    { "company": "WATG", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.watg.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "w11": [
    { "company": "Red Sea Global", "role": "OWNER", "phone": "", "email": "", "website": "https://www.redseaglobal.com/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "w12": [
    { "company": "China Railway Construction Corp.", "role": "MAIN", "phone": "", "email": "", "website": "https://www.crcc.cn/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Jeddah Central Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://www.jeddahcentral.com/", "vendorUrl": "https://jcd.sourcing.mn2.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "w13": [
    { "company": "Modern Building Leaders (MBL)", "role": "MAIN", "phone": "+966 920009764", "email": "info@mbl.com.sa", "website": "https://www.mbl.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.mbl.com.sa/contact-us" },
    { "company": "Jeddah Central Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://www.jeddahcentral.com/", "vendorUrl": "https://jcd.sourcing.mn2.ariba.com/ad/selfRegistration", "sourceUrl": "" },
  ],
  "w14": [
    { "company": "Jeddah Central Development Co.", "role": "OWNER", "phone": "", "email": "", "website": "https://www.jeddahcentral.com/", "vendorUrl": "https://jcd.sourcing.mn2.ariba.com/ad/selfRegistration", "sourceUrl": "" },
    { "company": "Heatherwick Studio", "role": "CONSULTANT", "phone": "+44 20 7833 8800", "email": "studio@heatherwick.com", "website": "https://www.heatherwick.com/", "vendorUrl": "", "sourceUrl": "https://www.heatherwick.com/contact/" },
  ],
  "w15": [
    { "company": "Ministry of Sport", "role": "OWNER", "phone": "+966 920011344", "email": "customer-care@mos.gov.sa", "website": "https://www.mos.gov.sa/", "vendorUrl": "", "sourceUrl": "https://www.mos.gov.sa/en/about-us/contact-us" },
  ],
  "w16": [
    { "company": "Lamar Holding", "role": "MAIN", "phone": "+973 1700 0512", "email": "info@lamar-holding.com", "website": "https://www.lamar-holding.com/", "vendorUrl": "", "sourceUrl": "https://www.lamar-holding.com/contact-us" },
    { "company": "Safari Holding", "role": "MAIN", "phone": "+966 11 231 5577", "email": "info@safari.com.sa", "website": "https://www.safari.com.sa/", "vendorUrl": "https://www.safari.com.sa/e-services/contractor-zone", "sourceUrl": "https://www.safari.com.sa/contact/saudi-arabia" },
    { "company": "ZATCA", "role": "OWNER", "phone": "19993", "email": "info@zatca.gov.sa", "website": "https://zatca.gov.sa/", "vendorUrl": "https://zatca.gov.sa/en/AboutUs/Pages/Procurement-and-Tenders.aspx", "sourceUrl": "https://zatca.gov.sa/en/MediaCenter/News/Pages/news-1202.aspx" },
    { "company": "National Center for Privatization (NCP)", "role": "OWNER", "phone": "+966 11 835 2354", "email": "info@ncp.gov.sa", "website": "https://ncp.gov.sa/", "vendorUrl": "", "sourceUrl": "https://ncp.gov.sa/en" },
    { "company": "Synergy Consulting", "role": "CONSULTANT", "phone": "+966 11 288 7004", "email": "synergy@synergyconsultingifa.com", "website": "https://www.synergyconsultingifa.com/", "vendorUrl": "", "sourceUrl": "https://www.synergyconsultingifa.com/contact-us/" },
  ],
  "w17": [
    { "company": "MOBCO Group", "role": "MAIN", "phone": "+966 11 293 5966", "email": "info.ksa@mobco-group.com", "website": "https://mobco-group.com/", "vendorUrl": "", "sourceUrl": "https://www.eyeofriyadh.com/directory/details/6652_mobco-group" },
    { "company": "Umm Al Qura for Development & Construction (Masar)", "role": "OWNER", "phone": "+966 92 001 1030", "email": "info@ummalqura.com.sa", "website": "https://www.ummalqura.com.sa/", "vendorUrl": "https://www.ummalqura.com.sa/ar/vendors-registration", "sourceUrl": "https://www.ummalqura.com.sa/en/contact" },
  ],
  "w18": [
    { "company": "BEC Arabia Contracting", "role": "MAIN", "phone": "+966 11 216 6633", "email": "info@becarabia.com", "website": "https://www.becarabia.com/", "vendorUrl": "https://www.becarabia.com/vendors-registration", "sourceUrl": "https://www.becarabia.com/" },
    { "company": "Umm Al Qura for Development & Construction (Masar)", "role": "OWNER", "phone": "+966 92 001 1030", "email": "info@ummalqura.com.sa", "website": "https://www.ummalqura.com.sa/", "vendorUrl": "https://www.ummalqura.com.sa/ar/vendors-registration", "sourceUrl": "https://www.ummalqura.com.sa/en/contact" },
  ],
  "w19": [
    { "company": "Umm Al Qura for Development & Construction (Masar)", "role": "OWNER", "phone": "+966 92 001 1030", "email": "info@ummalqura.com.sa", "website": "https://www.ummalqura.com.sa/", "vendorUrl": "https://www.ummalqura.com.sa/ar/vendors-registration", "sourceUrl": "https://www.ummalqura.com.sa/en/contact" },
    { "company": "Makkah Construction & Development Co.", "role": "OWNER", "phone": "+966 920022111", "email": "info@mcdc.com.sa", "website": "https://www.mcdc.com.sa/", "vendorUrl": "", "sourceUrl": "https://www.mcdc.com.sa/" },
    { "company": "Al-Rajhi United Real Estate", "role": "OWNER", "phone": "+966 11 225 0099", "email": "info@alrajhiunited.com", "website": "https://www.alrajhiunited.com/", "vendorUrl": "", "sourceUrl": "https://www.alrajhiunited.com/" },
  ],
  "w20": [
    { "company": "First Avenue", "role": "OWNER", "phone": "+966 11 236 2009", "email": "", "website": "https://the1stavenue.com.sa/", "vendorUrl": "", "sourceUrl": "https://the1stavenue.com.sa/" },
    { "company": "Dar Al-Majed", "role": "OWNER", "phone": "+966 920011719", "email": "", "website": "https://almajdiah.com/", "vendorUrl": "", "sourceUrl": "https://stockanalysis.com/quote/tadawul/4326/company" },
  ],
  "w21": [
    { "company": "Ladun Investment", "role": "OWNER", "phone": "+966 920011560", "email": "", "website": "https://www.ladun.sa/", "vendorUrl": "https://www.ladun.sa/ar/vendors", "sourceUrl": "https://www.ladun.sa/" },
    { "company": "Al-Ayuni Investment & Contracting", "role": "OWNER", "phone": "+966 11 240 5000", "email": "info@alayuni.com", "website": "http://al-ayuni.com/", "vendorUrl": "", "sourceUrl": "http://al-ayuni.com/" },
  ],
  "w22": [
    { "company": "Rua Al-Haram Al-Makki", "role": "OWNER", "phone": "", "email": "", "website": "https://www.ruaalharam.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Hanmi Global Saudi", "role": "CONSULTANT", "phone": "+966 11 460 0022", "email": "", "website": "https://www.hanmiglobal.com/", "vendorUrl": "", "sourceUrl": "https://www.hanmiglobal.com/en/about/organization.asp" },
    { "company": "Saudi Diyar Consultants", "role": "CONSULTANT", "phone": "+966 12 699 9888", "email": "info@diyar.com", "website": "https://diyar.com/", "vendorUrl": "", "sourceUrl": "https://diyar.com/Contactus" },
    { "company": "PLP Architecture", "role": "CONSULTANT", "phone": "+44 20 3006 3900", "email": "info@plparchitecture.com", "website": "https://plparchitecture.com/", "vendorUrl": "", "sourceUrl": "https://plparchitecture.com/contact/" },
  ],
  "w23": [
    { "company": "Alqaid", "role": "MAIN", "phone": "", "email": "", "website": "https://qaid.sa/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "Moventis", "role": "MAIN", "phone": "", "email": "", "website": "https://www.moventis.es/", "vendorUrl": "https://www.moventis.es/es/perfil-del-contratante", "sourceUrl": "" },
    { "company": "Waskita Karya", "role": "MAIN", "phone": "+62 21 850 8510", "email": "waskita@waskita.co.id", "website": "https://www.waskita.co.id/", "vendorUrl": "", "sourceUrl": "https://investor.waskita.co.id/newsroom/825677-AnnualReport2020-WSKT-att2.pdf" },
    { "company": "Mawgif", "role": "MAIN", "phone": "+966 920006636", "email": "", "website": "https://www.mawgif.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/mawgif" },
    { "company": "Royal Commission for Makkah City and Holy Sites (General Transport Center)", "role": "OWNER", "phone": "800 100 0041", "email": "care@rcmc.gov.sa", "website": "https://www.rcmc.gov.sa/", "vendorUrl": "", "sourceUrl": "https://discovermakkah.sa/en/pages/privacy-policy" },
  ],
  "w24": [
    { "company": "Umm Al-Qura University", "role": "OWNER", "phone": "6868", "email": "callcenter@uqu.edu.sa", "website": "https://uqu.edu.sa/", "vendorUrl": "", "sourceUrl": "https://moe.gov.sa/en/contact-and-participation/directories" },
    { "company": "National Center for Privatization (NCP)", "role": "OWNER", "phone": "+966 11 835 2354", "email": "info@ncp.gov.sa", "website": "https://ncp.gov.sa/", "vendorUrl": "", "sourceUrl": "https://ncp.gov.sa/en" },
  ],
  "w25": [
    { "company": "PowerChina", "role": "MAIN", "phone": "", "email": "saudi@powerchina-intl.com", "website": "https://en.powerchina.cn/", "vendorUrl": "", "sourceUrl": "https://en.powerchina.cn/2022-10/10/c_818487.htm" },
    { "company": "Elsewedy Electric", "role": "MAIN", "phone": "+966 920011899", "email": "", "website": "https://elsewedyelectric.com/", "vendorUrl": "", "sourceUrl": "https://elsewedyelectric.com/en/global-presence/gcc/ksa/" },
    { "company": "Sinohydro", "role": "MAIN", "phone": "", "email": "saudibranch@sinohydro.com", "website": "https://en.powerchina.cn/", "vendorUrl": "", "sourceUrl": "https://en.powerchina.cn/2022-10/10/c_818487.htm" },
    { "company": "ACWA Power (Al-Morjan Two Electricity Co.)", "role": "OWNER", "phone": "+966 11 283 5555", "email": "corporate.communications@acwapower.com", "website": "https://www.acwapower.com/", "vendorUrl": "https://eprocurement.acwapower.com/web/login.html", "sourceUrl": "https://www.acwapower.com/en/contact-us/" },
  ],
  "w26": [
    { "company": "Nesma & Partners Contracting", "role": "MAIN", "phone": "+966 13 851 9000", "email": "info@nesmapartners.com", "website": "https://nesmapartners.com/", "vendorUrl": "https://my.appianportals.com/expressionofinterest", "sourceUrl": "https://nesmapartners.com/en/vendors" },
    { "company": "Emaar The Economic City", "role": "OWNER", "phone": "", "email": "", "website": "https://www.kaec.net/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "w27": [
    { "company": "Matarat Holding", "role": "OWNER", "phone": "19544", "email": "info@matarat.com.sa", "website": "https://www.matarat.com.sa/", "vendorUrl": "https://matarat.com.sa/en-us/Pages/Vendors.aspx", "sourceUrl": "https://matarat.com.sa/" },
    { "company": "National Center for Privatization (NCP)", "role": "OWNER", "phone": "+966 11 835 2354", "email": "info@ncp.gov.sa", "website": "https://ncp.gov.sa/", "vendorUrl": "", "sourceUrl": "https://ncp.gov.sa/en" },
  ],
  "w28": [
    { "company": "Saudi Downtown Co.", "role": "OWNER", "phone": "920012252", "email": "contact@saudidowntown.com.sa", "website": "https://www.saudidowntown.com.sa/", "vendorUrl": "https://www.saudidowntown.com.sa/ar/vendors", "sourceUrl": "https://www.saudidowntown.com.sa/ar/contact-us" },
    { "company": "Cenomi Centers", "role": "OWNER", "phone": "+966 920000262", "email": "", "website": "https://centers.cenomi.com/", "vendorUrl": "", "sourceUrl": "https://centers.cenomi.com/sa-en/contact-us/" },
  ],
  "w29": [
    { "company": "China Railway 18th Bureau Group", "role": "MAIN", "phone": "+966 11 461 4001", "email": "", "website": "https://www.crcc.cn/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/companies/china-railway-18th-bureau-group/profile" },
    { "company": "Rua Al Madinah Holding", "role": "OWNER", "phone": "920035525", "email": "media@ruaalmadinah.com", "website": "https://www.ruaalmadinah.com/", "vendorUrl": "https://www.ruaalmadinah.com/suppliers/", "sourceUrl": "https://www.ruaalmadinah.com/contact-us/" },
    { "company": "P&T Architects & Engineers", "role": "CONSULTANT", "phone": "", "email": "", "website": "https://www.p-t-group.com/", "vendorUrl": "", "sourceUrl": "" },
    { "company": "KEO International Consultants", "role": "CONSULTANT", "phone": "+966 11 283 3900", "email": "", "website": "https://www.keo.com/", "vendorUrl": "", "sourceUrl": "https://www.keo.com/contact" },
    { "company": "Perkins Eastman", "role": "CONSULTANT", "phone": "+971 4 343 3632", "email": "", "website": "https://www.perkinseastman.com/", "vendorUrl": "", "sourceUrl": "https://www.perkinseastman.com/?p=88" },
    { "company": "Meinhardt", "role": "CONSULTANT", "phone": "+966 11 2011 080", "email": "info.sa@meinhardtgroup.com", "website": "https://meinhardtgroup.com/", "vendorUrl": "", "sourceUrl": "https://meinhardtgroup.com/offices/middle-east-africa/1000/" },
  ],
  "w30": [
    { "company": "Al-Mansouria General Contracting", "role": "MAIN", "phone": "+966 11 488 7449", "email": "", "website": "https://www.almansouryah.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/al-mansouryah-general-contracting-company" },
  ],
  "w31": [
    { "company": "ElKhereiji Commerce & Contracting", "role": "MAIN", "phone": "+966 12 667 4453", "email": "", "website": "https://www.el-khereiji.com/", "vendorUrl": "", "sourceUrl": "https://gludo.org/en/business-directory/1372-elkhereiji-commerce-contracting-co" },
    { "company": "Knowledge Economic City", "role": "OWNER", "phone": "+966 9200 08484", "email": "", "website": "https://madinahkec.com/", "vendorUrl": "", "sourceUrl": "https://madinahkec.com/en/contact-us" },
  ],
  "w32": [
    { "company": "Alghanim International", "role": "MAIN", "phone": "+966 14 840 5660", "email": "office.ksa@falghanim.com", "website": "https://www.falghanim.com/", "vendorUrl": "", "sourceUrl": "https://www.decypha.com/en/company-list/Branch-of-Al-Ghanim-International-General-Trading-and-Contracting-Company-300050" },
    { "company": "Knowledge Economic City", "role": "OWNER", "phone": "+966 9200 08484", "email": "", "website": "https://madinahkec.com/", "vendorUrl": "", "sourceUrl": "https://madinahkec.com/en/contact-us" },
  ],
  "w33": [
    { "company": "Tibah Airports (TAV Airports / Al-Rajhi Holding)", "role": "OWNER", "phone": "+966 14 813 9999", "email": "", "website": "https://www.tibahairports.com/", "vendorUrl": "", "sourceUrl": "https://www.protenders.com/en/companies/tibah-airports-operation-company" },
  ],
  "w34": [
    { "company": "ACWA Power", "role": "OWNER", "phone": "+966 11 283 5555", "email": "corporate.communications@acwapower.com", "website": "https://www.acwapower.com/", "vendorUrl": "https://eprocurement.acwapower.com/web/login.html", "sourceUrl": "https://www.acwapower.com/en/contact-us/" },
    { "company": "Tecnicas Reunidas", "role": "CONSULTANT", "phone": "+966 13 801 2501", "email": "esupplier@tecnicasreunidas.es", "website": "https://www.tecnicasreunidas.es/", "vendorUrl": "https://www.tecnicasreunidas.es/suppliers/", "sourceUrl": "https://www.tecnicasreunidas.es/en/contact/" },
    { "company": "Sinopec Guangzhou Engineering", "role": "CONSULTANT", "phone": "", "email": "", "website": "http://www.segroup.cn/", "vendorUrl": "", "sourceUrl": "" },
  ],
  "w35": [
    { "company": "Royal Commission for Jubail & Yanbu", "role": "OWNER", "phone": "+966 11 264 9000", "email": "ci@rcjy.gov.sa", "website": "https://www.rcjy.gov.sa/", "vendorUrl": "", "sourceUrl": "https://www.rcjy.gov.sa/contact-information-for-each-city-geosa" },
  ],
};
