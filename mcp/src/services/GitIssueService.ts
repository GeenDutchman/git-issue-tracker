import { spawn } from "child_process";
import { promisify } from "util";

/**
 * Result from executing a shell command
 */
export interface ShellResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  command: string;
  args: string[];
}

export interface IssueComment {
  contents: string;
}

/**
 * Parsed issue data from git-issue output
 */
export interface IssueData {
  id: string;
  hash: string;
  title: string;
  description?: string;
  state?: string;
  priority?: string;
  author?: string;
  created?: string;
  updated?: string;
  labels?: string[];
  assignee?: string;
  blocks?: string[];
  depends_on?: string[];
  parent_of?: string[];
  relates_to?: string[];
  comments?: IssueComment[];
}

/**
 * Service for executing git-issue shell commands and parsing results
 */
export class GitIssueService {
  private gitIssueBin: string;

  constructor(gitIssueBin: string = "git-issue") {
    this.gitIssueBin = gitIssueBin;
  }

  /**
   * Execute a git-issue command
   */
  async executeGitIssue(command: string, args: string[] = []): Promise<ShellResult> {
    return this.executeCommand(this.gitIssueBin, [command, ...args]);
  }

  /**
   * Execute a raw shell command
   */
  async executeCommand(command: string, args: string[] = []): Promise<ShellResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
        cwd: process.cwd(),
        env: process.env,
      });

      let stdout = "";
      let stderr = "";

      child.stdout?.on("data", (data) => {
        stdout += data.toString();
      });

      child.stderr?.on("data", (data) => {
        stderr += data.toString();
      });

      child.on("close", (code) => {
        const result: ShellResult = {
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode: code || 0,
          command,
          args,
        };

        if (code === 0) {
          resolve(result);
        } else {
          reject(new Error(`Command failed with exit code ${code}: ${stderr || stdout}`));
        }
      });

      child.on("error", (error) => {
        reject(new Error(`Failed to execute ${command}: ${error.message}`));
      });
    });
  }

  /**
   * Parse git-issue list output into structured data
   */
  parseIssueList(output: string): IssueData[] {
    const issues: IssueData[] = [];
    const lines = output.split("\n").filter(line => line.trim());

    for (const line of lines) {
      // Parse different git-issue output formats
      // Format: "HASH-PREFIX TITLE [STATE] [PRIORITY]"
      const match = line.match(/^(?<repo>[^\t]*)\t(?<issue_id>[^\t]*)\t(?<status>[^\t]*)\t(?<priority>[^\t]*)\t(?<assignee>[^\t]*)\t(?<role>[^\t]*)\t(?<updated>[^\t]*)\t(?<blocks>[^\t]*)\t(?<depends_on>[^\t]*)\t(?<parent_of>[^\t]*)\t(?<relates_to>[^\t]*)\t(?<title>.+)$/);

      if (match) {
        issues.push({
          id: match?.groups?.issue_id ?? "",
          hash: match?.groups?.issue_id ?? "",
          title: match?.groups?.title ?? "",
          state: match?.groups?.status ?? "",
          priority: match?.groups?.priority ?? "",
          assignee: match?.groups?.assignee ?? "",
          blocks: match?.groups?.blocks ? match.groups.blocks.split(",") : [],
          depends_on: match?.groups?.depends_on ? match.groups.depends_on.split(",") : [],
          parent_of: match?.groups?.parent_of ? match.groups.parent_of.split(",") : [],
          relates_to: match?.groups?.relates_to ? match.groups.relates_to.split(",") : [],
        });
      }
    }

    return issues;
  }

  /**
   * Parse git-issue show output into structured data
   */
  parseIssueShow(output: string): IssueData | null {
    const lines = output.split("\n");
    const issue: Partial<IssueData> = {};

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (trimmed.startsWith("id:")) {
        issue.id = trimmed.replace("id:", "").trim();
        issue.hash = issue.id;
      } else if (trimmed.startsWith("title:")) {
        issue.title = trimmed.replace("title:", "").trim();
      } else if (trimmed.startsWith("status:")) {
        issue.state = trimmed.replace("status:", "").trim();
      } else if (trimmed.startsWith("priority:")) {
        issue.priority = trimmed.replace("priority:", "").trim();
      } else if (trimmed.startsWith("author:")) {
        issue.author = trimmed.replace("author:", "").trim();
      } else if (trimmed.startsWith("created:")) {
        issue.created = trimmed.replace("created:", "").trim();
      } else if (trimmed.startsWith("description:")) {
        // Multi-line description handling
        issue.description = trimmed.replace("description:", "").trim();
        for (let j = i + 1; j < lines.length; j++) {
          const jline = lines[j];
          if (jline.startsWith(" ") || jline.trim() == "") {
            issue.description += "\n" + jline.trim();
          } else {
            i = j - 1;
            break;
          }
        }
      } else if (trimmed.startsWith("comment:")) {
        // Multi-line comment handling
        let comm = trimmed.replace("comment:", "").trim();
        for (let j = i + 1; j < lines.length; j++) {
          const jline = lines[j];
          if (jline.startsWith(" ") || jline.trim() == "") {
            comm += "\n" + jline.trim();
          } else {
            i = j - 1;
            break;
          }
        }
        if (issue.comments) {
          issue.comments.push({ contents: comm });
        } else {
          issue.comments = [{ contents: comm }];
        }
      }
    }

    return issue.id && issue.title ? issue as IssueData : null;
  }

  /**
   * Get current working directory git status
   */
  async getGitStatus(): Promise<{ isGitRepo: boolean; branch?: string }> {
    try {
      const result = await this.executeCommand("git", ["branch", "--show-current"]);
      return {
        isGitRepo: true,
        branch: result.stdout.trim() || "main"
      };
    } catch {
      return { isGitRepo: false };
    }
  }

  /**
   * Check if git-issue is available
   */
  async checkGitIssueAvailable(): Promise<boolean> {
    try {
      await this.executeCommand(this.gitIssueBin, ["--version"]);
      return true;
    } catch {
      try {
        // Try with full path
        await this.executeCommand("git", ["issue", "--version"]);
        this.gitIssueBin = "git issue";
        return true;
      } catch {
        return false;
      }
    }
  }
}