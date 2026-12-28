import JSZip from 'jszip';

// A made-up person and employers, shaped like LinkedIn's "Get a copy of your data" CSVs.
export const exportCsvs: Record<string, string> = {
  'Profile.csv': '\uFEFFFirst Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location\n'
    + 'Robin,Quill,,,,"Backend engineer, queues and APIs","Builds things.\nLikes tests.",Software,11211,"Brooklyn, New York, United States"\n',
  'Email Addresses.csv': 'Email Address,Confirmed,Primary,Updated On\n'
    + 'old@example.org,Yes,No,1/2/20\nrobin.quill@example.com,Yes,Yes,3/4/24\n',
  'PhoneNumbers.csv': 'Extension,Number,Type\n,555-0142,Mobile\n',
  'Positions.csv': 'Company Name,Title,Description,Location,Started On,Finished On\n'
    + 'Lanternfish Labs,Senior Engineer,"Queues, ""flush"" jobs",Brooklyn,Mar 2022,\n'
    + 'Pebble Freight,Engineer,,Remote,2019,Feb 2022\n'
    + 'Nowhere Inc,Intern,,,Someday,\n',
  'Education.csv': 'School Name,Start Date,End Date,Notes,Degree Name,Activities\n'
    + 'Northfield State University,2014,2018,,Bachelor of Science - BS,\n'
    + 'Harbor Night School,Sep 2019,Jun 2020,,Certificate,\n'
    + 'Ridge Academy,soon,,,High School Diploma,\n',
  'Skills.csv': 'Name\nTypeScript\nPostgreSQL\ntypescript\n',
  'messages.csv': 'FROM,TO,CONTENT\nsomeone,robin,never read\n',
};

export async function exportZip(
  files: Record<string, string> = exportCsvs, compression: 'DEFLATE' | 'STORE' = 'DEFLATE',
): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: 'nodebuffer', compression });
}
