import "dotenv/config";
import { GoogleAdapter } from "./packages/ai-google/dist/adapter.js";

async function main() {
	console.log("Testing Google Adapter directly...");
	const adapter = new GoogleAdapter();
	try {
		const res = await adapter.generate(
			{ model: "gemini-2.5-flash-preview-05-20" },
			{
				model: "gemini-2.5-flash-preview-05-20",
				messages: [
					{ role: "user", content: "Hello, reply with only the word OK." },
				],
			},
		);
		console.log("Success:", res);
	} catch (err) {
		console.error("Direct API Error:");
		console.error(err);
	}
}

main();
