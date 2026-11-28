import type { Application } from "./model";

type AdmissionsContact = {
  office: string;
  source: string;
} & ({ email: string; portal?: never } | { portal: string; email?: never });

const offices: Record<string, AdmissionsContact> = {
  "TU Delft": { office: "Contact Centre · 申请与资格", email: "contactcentre-esa@tudelft.nl", source: "https://www.tudelft.nl/en/onderwijs/opleidingen/bachelors/ae/bsc-aerospace-engineering/from-application-to-enrolment/application-procedure" },
  PSL: { office: "IBSAI 项目招生", email: "bachelor_science_ai@psl.eu", source: "https://ibsai.psl.eu/admission" },
  "KU Leuven": { office: "Admissions Office · 申请与材料", portal: "https://www.kuleuven.be/english/education/apply/forms/contactform", source: "https://www.kuleuven.be/english/apply/contact" },
  UTokyo: { office: "College of Design · 2027 招生咨询表", portal: "https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=T6978HAr10eaAgh1yvlMhAXxs_uJz1JEmgBBgjsab7hUQzROWEcyNkFLNlhMN0JTSjhFVFVUQlNJMiQlQCN0PWcu", source: "https://design.adm.u-tokyo.ac.jp/admissions/admissions-overview-2027/" },
  Bristol: { office: "Undergraduate Admissions", email: "choosebristol-ug@bristol.ac.uk", source: "https://www.bristol.ac.uk/study/undergraduate/contacts/" },
  Sheffield: { office: "Admissions Service", email: "study@sheffield.ac.uk", source: "https://sheffield.ac.uk/international/after-you-apply/undergraduate/application-faqs" },
  Manchester: { office: "Mechanical Engineering Admissions", email: "ug.mae.ce@manchester.ac.uk", source: "https://www.scieng.manchester.ac.uk/undergraduate-brochures/2027/mechanical-engineering/next-steps" },
  "imperial-de": { office: "Dyson School of Design Engineering", email: "design.engineering@imperial.ac.uk", source: "https://www.imperial.ac.uk/engineering/study/undergraduate/undergraduate-admissions/" },
  "imperial-eee": { office: "EEE Undergraduate Admissions", email: "admit.eee@imperial.ac.uk", source: "https://www.imperial.ac.uk/electrical-engineering/study/" },
  HKU: { office: "在审申请 · 申请门户 My Inbox", portal: "https://ug.hku.hk/hku-applicant/hku/index/login.xhtml", source: "https://admissions.hku.hk/contact-us" },
  HKUST: { office: "Undergraduate Recruitment and Admissions Office", email: "ugenquiry@ust.hk", source: "https://join.hkust.edu.hk/contact-us" },
  CUHK: { office: "International Students · Online enquiry", portal: "https://cloud.itsc.cuhk.edu.hk/webform/view.php?id=13640221", source: "https://admission.cuhk.edu.hk/contact-us/" },
  PolyU: { office: "中国内地非高考申请咨询", email: "polyu.njee@polyu.edu.hk", source: "https://www.polyu.edu.hk/study/ug/admissions/international-other-qualifications/international-other-qualifications-frequently" },
  CityUHK: { office: "非本地本科招生", email: "ugadm.intl@cityu.edu.hk", source: "https://www.cityu.edu.hk/admo/explore/contact-us" },
};

export function admissionsContact(project: Pick<Application, "short" | "program">) {
  if (project.short === "Manchester" && !/mechanical|机械/i.test(project.program)) return undefined;
  if (project.short === "UTokyo" && !/college of design|设计学院/i.test(project.program)) return undefined;
  if (project.short === "PSL" && !/IBSAI|artificial intelligence|science in AI|人工智能/i.test(project.program)) return undefined;
  if (project.short === "TU Delft" && !/aerospace|航空航天/i.test(project.program)) return undefined;
  if (project.short === "Imperial") {
    if (/design engineering|设计工程/i.test(project.program)) return offices["imperial-de"];
    if (/electrical and electronic engineering|电子与电气|电气与电子|^EEE$/i.test(project.program)) return offices["imperial-eee"];
    return undefined;
  }
  if (["PolyU", "CityUHK", "CUHK"].includes(project.short)) return undefined;
  return Object.hasOwn(offices, project.short) ? offices[project.short] : undefined;
}

export const topics = ["申请进度", "补件与收件", "成绩提交", "录取条件"] as const;
export type EmailTopic = typeof topics[number];
export type EmailLanguage = "中文" | "English";
export type Draft = { subject: string; body: string };
export type DraftDetails = { recipient: string; name: string; reference: string; ideas: string; language: EmailLanguage };

const requests: Record<EmailTopic, { subject: string; english: string; chinese: string }> = {
  "申请进度": { subject: "Application status", english: "Could you let me know whether anything is currently required from me and where I should check for the next update?", chinese: "想请您帮我核对一下目前的申请进度。如果有需要我补充的内容，麻烦告诉我。" },
  "补件与收件": { subject: "Supporting documents", english: "Could you confirm which supporting documents, if any, are still needed and how I should submit them?", chinese: "想请您帮我核对学校材料的提交情况。如有还需要准备的材料，烦请告诉我由谁提交、通过哪个入口。" },
  "成绩提交": { subject: "Submitting exam results", english: "Could you confirm how my exam results should be sent, who should send them, and the deadline that applies to my application?", chinese: "想请您帮我确认这项申请的成绩提交方式和截止日期。学校需要代交的部分，也请告诉我是否需要我另外准备材料。" },
  "录取条件": { subject: "Offer conditions", english: "Could you clarify the conditions listed for my application and how I should demonstrate that I have met them?", chinese: "想请您和我一起核对录取条件，以及后续需要提交的证明和截止日期。" },
};

export function draftFor(project: Pick<Application, "school" | "program" | "code">, topic: EmailTopic, details: DraftDetails): Draft {
  const course = project.program + (project.code ? ` (${project.code})` : "");
  const request = requests[topic];
  const { ideas, recipient, name, reference } = details;
  if (details.language === "中文") {
    return { subject: `${project.school} ${topic}｜2027 本科申请`,
      body: [`${recipient || "老师"}您好，`, `我想咨询${project.school} 2027 年本科申请，项目是 ${course}。${reference ? `我的申请编号是 ${reference}。` : ""}`,
        ideas, ideas ? "" : request.chinese, name ? `谢谢！\n${name}` : "谢谢！"].filter(Boolean).join("\n\n") };
  }
  return { subject: `${request.subject} | ${course} | 2027 entry`,
    body: [`Dear ${recipient || "Admissions Team"},`, `I am writing about my application to ${course} at ${project.school} for 2027 entry.${reference ? ` My application reference is ${reference}.` : ""}`,
      ideas, ideas ? "" : request.english, "Thank you for your help.", name && `Kind regards,\n${name}`].filter(Boolean).join("\n\n") };
}

export const isSingleAddress = (value: string) =>
  value.length <= 254 && /^[A-Za-z\d][A-Za-z\d._+-]*@[A-Za-z\d-]+(?:\.[A-Za-z\d-]+)+$/.test(value);

export function parseGeneratedDraft(output: string, details: DraftDetails): Draft | null {
  try {
    const { subject, body } = JSON.parse(output.replace(/^```(?:json)?\s*|\s*```$/gi, "")) as Partial<Draft>;
    const exactValues = [details.name, details.reference, ...(details.ideas.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}:\d{2}\b/g) ?? [])];
    if (typeof subject !== "string" || typeof body !== "string" || !subject.trim() || !body.trim() ||
        subject.length > 230 || body.length > 6000 || /[\r\n]/.test(subject) ||
        exactValues.some((value) => value && !body.includes(value))) return null;
    return { subject: subject.trim(), body: body.trim() };
  } catch {
    return null;
  }
}
