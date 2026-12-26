// Small made-up Form 4 files and filing lists for the tests.
type Trade = [code: string, on: string, shares: string, price: string];

export function form4(
  { title, director = "false", planned = "false", trades }: {
    title?: string;
    director?: string;
    planned?: string;
    trades: Trade[];
  },
): string {
  const rows = trades.map(([code, on, shares, price]) => `
    <nonDerivativeTransaction>
      <securityTitle><value>Common Stock</value></securityTitle>
      <transactionDate><value>${on}</value></transactionDate>
      <transactionCoding><transactionFormType>4</transactionFormType><transactionCode>${code}</transactionCode></transactionCoding>
      <transactionAmounts>
        <transactionShares><value>${shares}</value><footnoteId id="F1"/></transactionShares>
        <transactionPricePerShare>${
    price ? `<value>${price}</value>` : `<footnoteId id="F2"/>`
  }</transactionPricePerShare>
      </transactionAmounts>
    </nonDerivativeTransaction>`).join("");
  return `<?xml version="1.0"?>
<ownershipDocument>
  <issuer><issuerCik>0000000042</issuerCik><issuerTradingSymbol>ZED</issuerTradingSymbol></issuer>
  <reportingOwner>
    <reportingOwnerId><rptOwnerCik>0001</rptOwnerCik><rptOwnerName>Doe Jane</rptOwnerName></reportingOwnerId>
    <reportingOwnerAddress><rptOwnerStreet1>1 MAIN STREET</rptOwnerStreet1></reportingOwnerAddress>
    <reportingOwnerRelationship>
      <isDirector>${director}</isDirector><isOfficer>${title === undefined ? "0" : "1"}</isOfficer>
      <isTenPercentOwner>1</isTenPercentOwner>${
    title === undefined ? "" : `<officerTitle>${title}</officerTitle>`
  }
    </reportingOwnerRelationship>
  </reportingOwner>
  <aff10b5One>${planned}</aff10b5One>
  <nonDerivativeTable>${rows}</nonDerivativeTable>
</ownershipDocument>`;
}

export function submissionsOf(
  rows: Array<[form: string, accession: string, filed: string, document: string]>,
) {
  const column = (i: number) => rows.map((row) => row[i]);
  return {
    filings: {
      recent: {
        form: column(0),
        accessionNumber: column(1),
        filingDate: column(2),
        primaryDocument: column(3),
      },
    },
  };
}
