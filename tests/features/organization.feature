@organization
Feature: The organization, its projects and its members
  The console holds one organization. Its owner manages its members; a developer works on its projects and may not
  invite anyone.

  Scenario: The owner sees the organization and its project
    Given I am a logged in user with the "administrator" user
    When I go to the organization
    Then the organization should be named "Webship"
    And the organization should list the project "Shop"
    And the organization should not list the project "Webship test project"
    And the tab "Projects" should be selected

  Scenario: The members and their roles
    Given I am a logged in user with the "administrator" user
    When I go to the members of the organization
    Then the member "administrator" should have the role "Owner"
    And the member "developer" should have the role "Developer"
    And the list should show 2 rows

  Scenario: A developer may not invite
    Given I am a logged in user with the "developer" user
    When I invite "newcomer@example.com" to the organization
    Then the invitation should be refused with "not allowed to send invitations"

  Scenario: The sections of a project
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    Then the page heading should be "Shop"
    When I open "Databases" in the project menu
    Then the page heading should be "Databases"
    When I open "Auth" in the project menu
    Then the page heading should be "Auth"
    When I open the tab "Users"
    Then the tab "Users" should be selected
    When I open "Storage" in the project menu
    Then the page heading should be "Documents"
