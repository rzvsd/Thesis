// The companies of the check, chosen to be of different kinds. The number is the company's id at the SEC.
export const COMPANIES: Record<string, number> = Object.fromEntries(
  `
  Large technology, some with a stock split or an odd year end:
  AAPL=320193 MSFT=789019 NVDA=1045810 GOOGL=1652044 META=1326801 AMZN=1018724 ORCL=1341439 MU=723125 NFLX=1065280
  NOW=1373715 SHOP=1594805 AMD=2488 IBM=51143

  Shops, food, health, telephone:
  KO=21344 PEP=77476 WMT=104169 COST=909832 NKE=320187 MCD=63908 PG=80424 LLY=59478 JNJ=200406 UNH=731766 ORLY=898173
  VZ=732712 T=732717

  Industry, cars, oil, power:
  CAT=18230 GE=40545 BA=12927 DE=315189 F=37996 TSLA=1318605 HON=773840 DOV=29905 UPS=1090727 AAL=6201 XOM=2115436
  CVX=93410 NEE=753308 DUK=1326160 PCG=1004980

  Banks, cards, brokers, insurers, property:
  JPM=19617 BAC=70858 WFC=72971 GS=886982 USB=36104 CFR=39263 WAL=1212545 AXP=4962 SCHW=316709 PGR=80661 MET=1099219
  TRV=86312 ALL=899051 BRK-B=1067983 O=726728 PLD=1045609 SPG=1063761

  Small, making a loss, or new on the exchange:
  CROX=1334036 WDFC=105132 RIVN=1874178 PLUG=1093691 BYND=1655210 CRWV=1769628 RDDT=1713445 FIG=1579878

  Foreign, some in other currencies and accounting rules:
  ASML=937966 NVO=353278 SAP=1000184 TSM=1046179 TM=1094517 RY=1000275 CNI=16868
  `.split(/\s+/).filter((word) => word.includes("=")).map((word) => {
    const [ticker, id] = word.split("=");
    return [ticker, Number(id)];
  }),
);
