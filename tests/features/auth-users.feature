@auth
Feature: The users of a project
  The project "Shop" has two users. The console adds a user, refuses one whose email address is taken, and deletes one.

  Background:
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Auth" in the project menu
    And I open the tab "Users"

  Scenario: The users of the project
    Then the list should show 2 rows
    And the list should show a row with "Jane Customer"
    And the row with "John Customer" should show "john@example.org" in the column "Contact"
    When I search the list for "Jane"
    Then the list should show a row with "Jane Customer"
    And the list should not show a row with "John Customer"

  Scenario: A user whose email address is taken is refused
    When I open the dialog "Create User"
    And I fill in the dialog field "Name" with "Webship test Twin"
    And I fill in the dialog field "Email" with "jane@example.org"
    And I press "Create User" in the dialog
    Then I should see the error message "already exists in this project"
    And the dialog "Create User" should be open
    When I press "Cancel" in the dialog
    Then no dialog should be open

  Scenario: A user is created and deleted
    When I open the dialog "Create User"
    And I fill in the dialog field "Name" with "Webship test Kim"
    And I fill in the dialog field "Email" with "kim@example.org"
    And I press "Create User" in the dialog
    Then I should see the success message "User created successfully"
    And the list should show a row with "Webship test Kim"
    When I open the user "Webship test Kim"
    Then the page heading should be "Webship test Kim"
    When I open the dialog "Delete user"
    Then the dialog should ask "Are you sure you want to delete"
    When I press "Delete" in the dialog
    Then I should see the success message "Webship test Kim has been deleted"
    And the list should not show a row with "Webship test Kim"
